package main

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

func limit(s string, n int) bool { return utf8.RuneCountInString(s) <= n }
func (s Shop) valid() bool {
	return valid(s.Name, 32) && s.Price > 0 && s.Price <= 10000000 && limit(s.Kind, 30) && limit(s.Place, 80) && limit(s.Note, 150)
}
func (e Event) duplicate(name string, except int) bool {
	for i, m := range e.Members {
		if i != except && strings.EqualFold(strings.TrimSpace(m.Name), strings.TrimSpace(name)) {
			return true
		}
	}
	return false
}

type Reservation struct {
	Table, Arrival, Note string
	Guests               int
}

func (r Reservation) summary(e Event) (string, error) {
	if !date(r.Arrival) || r.Arrival[:10] != e.Start[:10] || r.Guests < len(e.Members) || r.Guests > 100 || !limit(r.Table, 40) || !limit(r.Note, 150) {
		return "", errors.New("订位人数不能少于成员数，到店时间应在聚会当天")
	}
	return strings.Trim(strings.Join([]string{r.Table, fmt.Sprintf("%d 位", r.Guests), strings.Replace(r.Arrival, "T", " ", 1) + " 到店", r.Note}, " · "), " ·"), nil
}
func (d Draft) validateFees(n int) error {
	if d.Lucky < 0 || d.Lucky > n || !limit(d.Stamp, 16) || !limit(d.Coupon, 20) {
		return errors.New("请核对尾差设置")
	}
	if d.Minimum < 0 || d.Minimum > 10000000 || d.SeatFee < 0 || d.SeatFee > 10000000 || d.Discount < 0 || d.Discount > d.Total || d.Discount > 10000000 || d.Fee < 0 || d.Fee > 10000000 || !slices.Contains([]int{0, 10, 100}, d.RoundTo) || d.ExtraTo < 0 || d.ExtraTo > n || !limit(d.Note, 200) {
		return errors.New("请检查费用、抹零和尾差设置，优惠不能超过小票金额")
	}
	return nil
}
func (e Event) validateReceipt(d Draft) error {
	if err := e.checkLines(d.Lines); err != nil {
		return err
	}
	total := 0
	for i, l := range d.Lines {
		total += l.Amount
		if len(l.Weights) != len(e.Members) {
			return fmt.Errorf("第 %d 行参与人数不匹配", i+1)
		}
		if len(l.DrinkExceptions) > len(e.Members) {
			return errors.New("请核对临时饮酒名单")
		}
		for _, j := range l.DrinkExceptions {
			if j < 0 || j >= len(e.Members) || l.Kind != "酒水" || e.Members[j].Drink {
				return errors.New("本项饮酒例外无效")
			}
		}
		for j, w := range l.Weights {
			m := e.Members[j]
			if w < 0 || w > l.Qty || (!l.Units && w > 1) || w > 0 && (l.Kind == "酒水" && !m.Drink && !slices.Contains(l.DrinkExceptions, j) || m.Leave != "" && m.Leave < l.At) {
				return fmt.Errorf("第 %d 行的分配与份数或成员偏好冲突", i+1)
			}
		}
		if l.Units && sum(l.Weights) > l.Qty {
			return fmt.Errorf("第 %d 行分配超过总份数", i+1)
		}
	}
	if total != d.Total {
		return errors.New("票面金额与明细不一致")
	}
	return d.validateFees(len(e.Members))
}
func sameTicket(a, b Draft) bool {
	if a.Total != b.Total || len(a.Lines) != len(b.Lines) {
		return false
	}
	for i, l := range a.Lines {
		r := b.Lines[i]
		if l.Name != r.Name || l.At != r.At || l.Qty != r.Qty || l.Amount != r.Amount || l.Kind != r.Kind || l.Note != r.Note {
			return false
		}
	}
	return true
}
