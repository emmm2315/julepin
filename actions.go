package main

import (
	"errors"
	"fmt"
	"slices"
	"strings"
)

var errFormConflict = errors.New("另一窗口更新了这份表单，请核对两份内容再保存")

type Input struct {
	AcceptChanges bool
	Previous      *int
	FormVersion   *int
	Target        string
	Event
	Profile               Person
	Index, Value, Version int
	Text                  string
	Reservation           Reservation
	Payment               *int
}

func (e *Event) apply(action string, x Input, me int) error {
	bad := errors.New("当前阶段不能执行此操作，请检查填写内容")
	m := &e.Members[me]
	s := e.Stage
	if s == "归档" && action != "review" {
		return errors.New("已归档，账目只读")
	}
	form := action == "preferences" || action == "wish" || action == "nominate" || action == "review"
	if form && x.FormVersion != nil && *x.FormVersion != m.Edits[action] {
		return errFormConflict
	}
	switch action {
	case "nominate":
		if s != "邀请" || len(x.Shops) != 1 {
			return bad
		}
		v := x.Shops[0]
		if !v.valid() {
			return bad
		}
		m.Nomination = &v
	case "wish":
		if s != "点菜" || len(x.Order) != 1 {
			return bad
		}
		l := x.Order[0]
		if !limit(l.Note, 150) || !valid(l.Name, 40) || !slices.Contains(dishKinds, l.Kind) || l.Qty < 1 || l.Qty > 99 || l.Amount < 0 || l.Amount > maxLineCents || l.Amount*l.Qty > maxLineCents {
			return errors.New("请检查菜名、分类与份数，预计小计不能超过 10 万元")
		}
		m.Wish = &Line{Name: l.Name, Qty: l.Qty, Note: l.Note, Kind: l.Kind, At: e.Start, Amount: l.Amount}
	case "preferences":
		if s != "邀请" || !x.Profile.check(e.Start) {
			return bad
		}
		if e.duplicate(x.Profile.Name, me) {
			return errors.New("昵称已被使用，请换一个")
		}
		m.Person = x.Profile
	case "vote":
		if s != "投票" || x.Round != e.Round || x.Value < 0 || x.Value > len(e.Shops) {
			return bad
		}
		m.Vote = x.Value
		m.Skipped = false
	case "confirm", "transfer", "withdraw-transfer", "dispute":
		if s != "结算" || m.Issue != "" {
			return bad
		}
		bill := e.Bills[len(e.Bills)-1]
		switch action {
		case "dispute":
			if !valid(x.Text, 300) {
				return bad
			}
			var subject string
			switch x.Target {
			case "", "line":
				if x.Index < 0 || x.Index >= len(bill.Lines) || bill.Shares[x.Index][me] <= 0 {
					return errors.New("请选择本人参与的消费明细")
				}
				subject = fmt.Sprintf("第 %d 行 %s · 个人 %.2f 元", x.Index+1, bill.Lines[x.Index].Name, float64(bill.Shares[x.Index][me])/100)
			case "service":
				subject = fmt.Sprintf("餐位及附加费 · %.2f 元", float64(bill.Service[me])/100)
			case "rebate":
				subject = fmt.Sprintf("优惠及抹零 · %.2f 元", float64(bill.Rebate[me])/100)
			case "total":
				subject = fmt.Sprintf("个人应付 · %.2f 元", float64(bill.Due[me])/100)
			default:
				return bad
			}
			m.Issue = fmt.Sprintf("第%d版 · %s · %s", len(e.Bills), subject, strings.TrimSpace(x.Text))
			m.Reply = ""
			e.Log = append(e.Log, m.Name+" 提出异议："+m.Issue)
		case "transfer", "withdraw-transfer":
			// A partial collection can change the balance without a new bill.
			if (x.Previous == nil && m.Paid != 0) || (x.Previous != nil && *x.Previous != m.Paid) {
				return errors.New("实收金额已变化，请核对当前待付金额再操作")
			}
			if action == "withdraw-transfer" {
				if m.Reported == 0 || m.Reported != bill.Due[me] || x.Value != m.Reported {
					return errors.New("这笔转账标记已变更，无法撤回")
				}
				m.Reported, m.Method = 0, ""
				e.Log = append(e.Log, m.Name+" 撤回了转账标记")
				break
			}
			if !valid(x.Text, 60) || m.Paid >= bill.Due[me] || m.Reported != 0 {
				return bad
			}
			m.Confirmed = true
			m.Method = x.Text
			m.Reported = bill.Due[me]
		case "confirm":
			m.Confirmed = true
		}
	case "review":
		if s != "归档" || x.Value < 1 || x.Value > 5 || !limit(x.Text, 300) {
			return bad
		}
		m.Stars = x.Value
		m.Review = x.Text
	default:
		if me != 0 {
			return errors.New("仅发起人可操作")
		}
		switch action {
		case "info":
			if s != "邀请" || !limit(x.Note, 300) || !valid(x.Title, 16) || !valid(x.Zone, 40) || !date(x.Start) || x.Budget <= 0 || x.Budget > 10000000 {
				return bad
			}
			for _, member := range e.Members {
				if !member.Person.check(x.Start) {
					return errors.New("开餐时间晚于成员离场时间，请先调整偏好")
				}
			}
			e.Title = strings.TrimSpace(x.Title)
			e.Start = x.Start
			e.Zone = x.Zone
			e.Budget = x.Budget
			e.Note = x.Note
		case "recheck":
			if s != "分账" {
				return bad
			}
			if x.Draft.Lines != nil {
				if !sameTicket(x.Draft, e.Draft) {
					return bad
				}
				if err := e.validateReceipt(x.Draft); err != nil {
					return err
				}
				e.Draft = x.Draft
			}
			e.Stage = "核票"
		case "start":
			if s != "邀请" || len(x.Shops) < 2 || len(x.Shops) > 12 {
				return errors.New("请提供 2 至 12 家候选餐厅")
			}
			seen := map[string]bool{}
			for _, v := range x.Shops {
				if !v.valid() || seen[strings.ToLower(strings.TrimSpace(v.Name))] {
					return errors.New("餐厅名称需唯一，人均价格应为正数")
				}
				seen[strings.ToLower(strings.TrimSpace(v.Name))] = true
			}
			e.Shops = x.Shops
			e.Candidates = x.Shops
			e.Round++
			e.Stage = "投票"
		case "skip":
			if s != "投票" || x.Round != e.Round || x.Index <= 0 || x.Index >= len(e.Members) || e.Members[x.Index].Vote != 0 || x.Value < 0 || x.Value > 1 {
				return bad
			}
			pending := &e.Members[x.Index]
			if (x.Value == 1) == pending.Skipped {
				return bad
			}
			pending.Skipped = x.Value == 1
			label := "恢复投票"
			if pending.Skipped {
				label = "跳过投票"
			}
			e.Log = append(e.Log, fmt.Sprintf("第 %d 轮 · %s %s", e.Round, pending.Name, label))
		case "reopen":
			if s != "投票" {
				return bad
			}
			for i := range e.Members {
				e.Members[i].Skipped = false
				e.Members[i].Vote = 0
			}
			if len(e.Candidates) > 0 {
				e.Shops = e.Candidates
			}
			e.Log = append(e.Log, fmt.Sprintf("撤回第 %d 轮投票，重新开放邀请", e.Round))
			e.Stage = "邀请"
		case "lock", "runoff":
			if s != "投票" {
				return bad
			}
			counts := make([]int, len(e.Shops))
			top := 0
			for _, p := range e.Members {
				if p.Skipped {
					continue
				}
				if p.Vote == 0 {
					return errors.New("还有成员未投票")
				}
				counts[p.Vote-1]++
				top = max(top, counts[p.Vote-1])
			}
			if top == 0 {
				return errors.New("至少需要一张有效票")
			}
			var winners []Shop
			for i, v := range counts {
				if v == top {
					winners = append(winners, e.Shops[i])
					e.Winner = i
				}
			}
			if action == "runoff" {
				if len(winners) < 2 {
					return bad
				}
				e.Round++
				e.Shops = winners
				for i := range e.Members {
					e.Members[i].Vote = 0
					e.Members[i].Skipped = false
				}
			} else {
				if len(winners) > 1 {
					return errors.New("最高票相同，请开启加赛")
				}
				e.Stage = "点菜"
			}
		case "order":
			if s != "点菜" {
				return bad
			}
			if err := e.checkLines(x.Order); err != nil {
				return err
			}
			e.Order = x.Order
			e.numberOrder()
			summary, err := x.Reservation.summary(*e)
			if err != nil {
				return err
			}
			e.Booking = summary
			e.Stage = "核票"
		case "receipt", "draft", "publish":
			if action == "receipt" && s != "核票" || action == "draft" && s != "分账" || action == "publish" && s != "分账" && s != "结算" {
				return bad
			}
			if action != "receipt" && !sameTicket(x.Draft, e.Draft) {
				return errors.New("小票明细已变化，请重新核票")
			}
			if err := e.validateReceipt(x.Draft); err != nil {
				return err
			}
			if action == "receipt" {
				if err := e.reviewTicket(x.Draft, x.AcceptChanges); err != nil {
					return err
				}
			}
			if action != "publish" {
				if s == "结算" {
					return bad
				}
				e.Stage = "分账"
				e.Draft = x.Draft
				return nil
			}
			if s == "核票" {
				return bad
			}
			b, err := e.calculate(x.Draft)
			if err != nil {
				return err
			}
			if s == "结算" && !valid(x.Text, 200) {
				return errors.New("请填写改账原因")
			}
			if len(e.Bills) > 0 {
				previous := e.Bills[len(e.Bills)-1]
				for i := range e.Members {
					p := &e.Members[i]
					if !b.samePersonalBill(previous, i) {
						p.Confirmed = false
					}
					if previous.Due[i] != b.Due[i] {
						p.Reported = 0
					}
				}
			}
			e.Bills = append(e.Bills, b)
			e.Draft = x.Draft
			e.Stage = "结算"
			e.Log = append(e.Log, fmt.Sprintf("发布第 %d 版账单 %s", len(e.Bills), x.Text))
		case "correct-payment":
			return e.correctPayment(x)
		case "resolve", "paid":
			if s != "结算" || x.Index < 0 || x.Index >= len(e.Members) || !valid(x.Text, 200) {
				return bad
			}
			p := &e.Members[x.Index]
			if action == "resolve" {
				if p.Issue == "" {
					return bad
				}
				p.Issue = ""
				p.Reply = x.Text
				e.Log = append(e.Log, p.Name+" 异议回复："+x.Text)
			} else {
				if p.Issue != "" {
					return bad
				}
				due := e.Bills[len(e.Bills)-1].Due[x.Index]
				diff := due - p.Paid
				amount := diff
				if amount < 0 {
					amount = -amount
				}
				if x.Payment != nil {
					if *x.Payment <= 0 || *x.Payment > amount {
						return errors.New("本次金额需大于零且不能超过待结差额")
					}
					amount = *x.Payment
				}
				if amount == 0 {
					return errors.New("该成员已结清")
				}
				if diff < 0 {
					amount = -amount
				}
				e.Log = append(e.Log, fmt.Sprintf("%s 到账调整 %.2f 元 · %s", p.Name, float64(amount)/100, x.Text))
				kind := "收款"
				if amount < 0 {
					kind = "退款"
				}
				e.recordPayment(x.Index, p.Paid+amount, kind, x.Text)
			}
		case "collect":
			if s != "结算" {
				return bad
			}
			due := e.Bills[len(e.Bills)-1].Due
			amount := 0
			for j, p := range e.Members {
				if p.Issue != "" || p.Paid > due[j] {
					return errors.New("请先处理异议和退款")
				}
				amount += due[j] - p.Paid
			}
			if amount <= 0 || amount != x.Value {
				return errors.New("待收金额已变化，请重新核对")
			}
			for j := range e.Members {
				p := &e.Members[j]
				if p.Paid < due[j] {
					e.recordPayment(j, due[j], "批量收齐", "线下已收齐")
					p.Method = "线下已收齐"
				}
			}
			e.Log = append(e.Log, fmt.Sprintf("核对收齐 · %.2f 元", float64(amount)/100))
		case "archive":
			if s != "结算" {
				return bad
			}
			for i, p := range e.Members {
				if p.Issue != "" || p.Paid != e.Bills[len(e.Bills)-1].Due[i] {
					return errors.New("请先处理异议并结清全部差额")
				}
			}
			e.Stage = "归档"
		default:
			return bad
		}
	}
	if form {
		if m.Edits == nil {
			m.Edits = make(map[string]int)
		}
		m.Edits[action]++
	}
	return nil
}
