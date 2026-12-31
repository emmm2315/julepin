package main

import (
	"errors"
	"fmt"
	"strings"
	"time"
)

// Payment entries are append-only. Their sum is the change since the last
// legacy balance for events created before the ledger was introduced.
type PaymentEntry struct {
	Member                    int
	Version                   int
	Previous, Amount, Balance int
	Action, Reason            string
	At                        time.Time
}

func (e *Event) recordPayment(index, balance int, action, reason string) {
	p := &e.Members[index]
	e.Ledger = append(e.Ledger, PaymentEntry{Member: index, Version: len(e.Bills), Previous: p.Paid, Amount: balance - p.Paid, Balance: balance, Action: action, Reason: strings.TrimSpace(reason), At: time.Now().UTC()})
	p.Paid = balance
	p.Reported = 0
	p.Confirmed = balance > 0 && !p.NeedsReview
	if balance == 0 {
		p.Method = ""
	}
}

func (e *Event) correctPayment(x Input) error {
	if e.Stage != "结算" || x.Index < 0 || x.Index >= len(e.Members) || !valid(x.Text, 160) || x.Payment == nil || x.Previous == nil {
		return errors.New("请选择成员，输入实际已收金额和更正原因")
	}
	p := e.Members[x.Index]
	if p.Issue != "" {
		return errors.New("请先处理这位成员的异议")
	}
	if *x.Previous != p.Paid {
		return errors.New("已收金额发生变化，请核对最新记录")
	}
	if *x.Payment == p.Paid {
		return errors.New("更正后的金额未变")
	}
	// A mistaken refund can be reversed, including after the bill was reduced.
	ceiling := max(e.Bills[len(e.Bills)-1].Due[x.Index], p.Paid)
	found := p.Paid > 0
	for _, entry := range e.Ledger {
		if entry.Member == x.Index {
			found = true
			ceiling = max(ceiling, entry.Previous, entry.Balance)
		}
	}
	if !found {
		return errors.New("该成员还没有收款记录，请使用确认到账")
	}
	if *x.Payment < 0 || *x.Payment > ceiling {
		return fmt.Errorf("实际已收金额应在 0 到 %.2f 元之间", float64(ceiling)/100)
	}
	e.recordPayment(x.Index, *x.Payment, "更正", x.Text)
	e.Log = append(e.Log, fmt.Sprintf("%s 更正实收 %.2f → %.2f 元 · %s", p.Name, float64(p.Paid)/100, float64(*x.Payment)/100, strings.TrimSpace(x.Text)))
	return nil
}
