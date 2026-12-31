package main

import (
	"errors"
	"slices"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

type Person struct {
	Name, Heat, Leave, Note string
	Avoid                   []string
	Drink                   bool
}
type Member struct {
	Edits       map[string]int `json:",omitempty"`
	Skipped     bool
	NeedsReview bool
	Person
	Nomination                   *Shop
	Wish                         *Line
	Vote, Stars                  int
	Review, Issue, Reply, Method string
	Paid, Reported               int
	Confirmed                    bool
}
type Shop struct {
	Name, Place, Kind, Photo, Note string
	Price                          int
}
type Line struct {
	Source               int
	Name, Kind, At, Note string
	Qty, Amount          int
	Units                bool
	Weights              []int
	DrinkExceptions      []int
}
type Draft struct {
	Sample                             bool
	Lines                              []Line
	Lucky                              int
	Stamp, Coupon                      string
	Total, Discount, Fee               int
	SeatFee, Minimum, RoundTo, ExtraTo int
	Equal                              bool
	Note                               string
}
type Bill struct {
	Draft
	Saving, Rounding     int
	Tail                 int
	Adjust               []int
	Shares               [][]int
	Due, Rebate, Service []int
}
type Event struct {
	ReviewTracking                        bool `json:",omitempty"`
	Candidates                            []Shop
	Ledger                                []PaymentEntry
	Example                               bool
	Title, Start, Zone, Note, Stage, Code string
	Budget, Revision, Round, Winner       int
	Members                               []Member
	Shops                                 []Shop
	Order                                 []Line
	Booking                               string
	Draft                                 Draft
	Bills                                 []Bill
	Log                                   []string
}

const maxMembers = 50
const maxLineCents = 10000000

var dishKinds = []string{"", "主食", "菜品", "酒水", "饮料", "其他"}

// A member approves the itemized receipt. A changed allocation can leave the
// same amount due, so payment reports and approvals must be handled separately.
func (b Bill) samePersonalBill(prev Bill, seat int) bool {
	if b.Due[seat] != prev.Due[seat] || b.Rebate[seat] != prev.Rebate[seat] || b.Service[seat] != prev.Service[seat] {
		return false
	}
	// sameTicket guarantees stable lines and order across published versions.
	for i, l := range b.Lines {
		if b.Shares[i][seat] != prev.Shares[i][seat] {
			return false
		}
		if b.Shares[i][seat] > 0 && (l.Units != prev.Lines[i].Units || l.Weights[seat] != prev.Lines[i].Weights[seat]) {
			return false
		}
	}
	return true
}

// The host reviews their own changes when publishing. Example seats have no
// member sessions. All other same-total reallocations need an explicit review.
func (e *Event) trackReviews(previous, next Bill) {
	e.ReviewTracking = true
	for i := range e.Members {
		p := &e.Members[i]
		if next.samePersonalBill(previous, i) {
			continue
		}
		p.Confirmed = false
		if previous.Due[i] != next.Due[i] {
			p.Reported = 0
		} else if i != 0 && !e.Example {
			p.NeedsReview = true
		}
	}
}

// Old records have no NeedsReview field. Recover the pending state without
// reopening archived bills or invalidating a member's explicit confirmation.
func (e *Event) upgradeReviews() {
	n := len(e.Bills)
	if e.Stage != "结算" || e.Example || n < 2 || e.ReviewTracking {
		return
	}
	e.ReviewTracking = true
	previous, latest := e.Bills[n-2], e.Bills[n-1]
	for i := 1; i < len(e.Members); i++ {
		p := &e.Members[i]
		if !p.Confirmed && !p.NeedsReview && previous.Due[i] == latest.Due[i] && !latest.samePersonalBill(previous, i) {
			p.NeedsReview = true
		}
	}
}

// Retain the indices needed for disputes, but return only the member's own
// amounts and dishes. A projection must never modify the shared event.
func (b Bill) forMember(me int) Bill {
	own := func(values []int) []int {
		if len(values) <= me {
			return nil
		}
		v := make([]int, len(values))
		v[me] = values[me]
		return v
	}
	b.Due, b.Rebate, b.Service, b.Adjust = own(b.Due), own(b.Rebate), own(b.Service), own(b.Adjust)
	b.Lines = slices.Clone(b.Lines)
	b.Shares = slices.Clone(b.Shares)
	for i, l := range b.Lines {
		b.Shares[i] = own(b.Shares[i])
		if len(b.Shares[i]) <= me || b.Shares[i][me] == 0 {
			b.Lines[i] = Line{}
			continue
		}
		l.Weights = own(l.Weights)
		l.DrinkExceptions = nil
		l.Note = ""
		b.Lines[i] = l
	}
	if b.Lucky != me+1 {
		b.Lucky, b.Stamp = 0, ""
	}
	return b
}

func valid(s string, n int) bool { return strings.TrimSpace(s) != "" && utf8.RuneCountInString(s) <= n }
func date(s string) bool         { _, err := time.Parse("2006-01-02T15:04", s); return err == nil }
func (p Person) check(start string) bool {
	if !limit(p.Note, 150) || len(p.Avoid) > 4 || !slices.Contains([]string{"", "不辣", "微辣", "中辣", "重辣"}, p.Heat) {
		return false
	}
	for _, a := range p.Avoid {
		if !slices.Contains([]string{"不吃香菜", "海鲜过敏", "不吃内脏", "不吃花生"}, a) {
			return false
		}
	}
	return valid(p.Name, 16) && (p.Leave == "" || date(p.Leave) && p.Leave >= start)
}
func sum(a []int) int {
	t := 0
	for _, v := range a {
		t += v
	}
	return t
}

// For item lines only, remember the next seat within each group tied at
// the cutoff. A 64-bit mask covers all maxMembers seats. State is per bill.
type tieTurns map[uint64]int

func distribute(amount int, w []int, offset int, turns tieTurns) []int {
	n := len(w)
	out := make([]int, n)
	total := sum(w)
	if total == 0 {
		return out
	}
	ids := make([]int, n)
	for i, v := range w {
		out[i] = amount * v / total
		ids[i] = (i + offset) % n
	}
	remainder := func(id int) int { return amount * w[id] % total }
	sort.SliceStable(ids, func(i, j int) bool { return remainder(ids[i]) > remainder(ids[j]) })
	left := amount - sum(out)
	for left > 0 {
		end := 1
		for end < len(ids) && remainder(ids[end]) == remainder(ids[0]) {
			end++
		}
		group := ids[:end]
		count := min(left, end)
		first := 0
		if turns != nil && count < end {
			var mask uint64
			for _, seat := range group {
				mask |= 1 << seat
			}
			first = turns[mask]
			turns[mask] = (first + count) % end
		}
		for i := 0; i < count; i++ {
			out[group[(first+i)%end]]++
		}
		left -= count
		ids = ids[end:]
	}
	return out
}
func (e Event) checkLines(lines []Line) error {
	if len(lines) == 0 || len(lines) > 100 {
		return errors.New("请填写 1 至 100 条明细")
	}
	for _, l := range lines {
		if !slices.Contains(dishKinds, l.Kind) || !limit(l.Note, 150) || !valid(l.Name, 40) || l.Amount <= 0 || l.Amount > maxLineCents || l.Qty < 1 || l.Qty > 999 || !date(l.At) || l.At < e.Start {
			return errors.New("请检查菜名、金额、份数和时间，加点不能早于开餐")
		}
	}
	return nil
}
func (e Event) calculate(d Draft) (Bill, error) {
	n := len(e.Members)
	b := Bill{Draft: d, Due: make([]int, n)}
	if err := e.validateReceipt(d); err != nil {
		return b, err
	}
	total := d.Total
	ones := make([]int, n)
	for j := range ones {
		ones[j] = 1
	}
	offset := max(0, d.ExtraTo-1)
	var turns tieTurns
	if d.ExtraTo == 0 {
		turns = make(tieTurns)
	}
	for _, l := range d.Lines {
		if sum(l.Weights) == 0 || l.Units && sum(l.Weights) != l.Qty {
			return b, errors.New(l.Name + " 尚未分配完整")
		}
		shares := distribute(l.Amount, l.Weights, offset, turns)
		b.Shares = append(b.Shares, shares)
		for j, v := range shares {
			b.Due[j] += v
		}
	}
	weights := b.Due
	if d.Equal {
		weights = ones
	}
	if total >= d.Minimum {
		b.Saving = d.Discount
	}
	service := d.Fee + d.SeatFee*n
	if d.RoundTo > 0 {
		b.Rounding = (total + service - b.Saving) % d.RoundTo
	}
	b.Rebate = distribute(b.Saving+b.Rounding, weights, offset, nil)
	b.Service = distribute(service, ones, offset, nil)
	// Compare independently rounded rebates with the exact table discount.
	b.Adjust = make([]int, n)
	rounded := make([]int, n)
	den := sum(weights)
	for i, w := range weights {
		rounded[i] = ((b.Saving+b.Rounding)*w + den/2) / den
	}
	b.Tail = sum(rounded) - b.Saving - b.Rounding
	if d.Lucky > 0 && b.Tail != 0 {
		b.Rebate = rounded
		b.Adjust[d.Lucky-1] = b.Tail
	} else {
		for i := range rounded {
			b.Adjust[i] = rounded[i] - b.Rebate[i]
		}
	}

	for i := range b.Due {
		if d.Lucky > 0 {
			b.Rebate[i] -= b.Adjust[i]
		}
		b.Due[i] += b.Service[i] - b.Rebate[i]
		if b.Due[i] < 0 {
			return b, errors.New("均摊优惠超过个人消费，请改用按比例优惠")
		}
	}
	return b, nil
}
