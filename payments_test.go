package main

import "testing"

func TestCorrectPayment(t *testing.T) {
	e := Event{Stage: "结算", Members: []Member{{Person: Person{Name: "甲"}}, {Person: Person{Name: "乙"}}}, Bills: []Bill{{Due: []int{0, 1400}}}}
	from, to := 1400, 800
	x := Input{Index: 1, Text: "实际收到 8 元", Payment: &to, Previous: &from}
	if e.apply("correct-payment", x, 0) == nil {
		t.Fatal("不能更正未登记的收款")
	}
	if err := e.apply("paid", Input{Index: 1, Text: "现金"}, 0); err != nil {
		t.Fatal(err)
	}
	if e.apply("correct-payment", x, 1) == nil {
		t.Fatal("只有发起人能更正")
	}
	if err := e.apply("correct-payment", x, 0); err != nil {
		t.Fatal(err)
	}
	if e.Members[1].Paid != 800 || len(e.Ledger) != 2 || e.Ledger[0].Amount != 1400 || e.Ledger[1].Amount != -600 || e.Ledger[1].Reason != x.Text {
		t.Fatal(e.Ledger)
	}
	if e.apply("archive", Input{}, 0) == nil {
		t.Fatal("仍有 6 元未收")
	}
	if e.apply("correct-payment", x, 0) == nil {
		t.Fatal("不能重放旧余额")
	}
	from = 800
	for _, n := range []int{-1, 800, 1401} {
		to = n
		if e.apply("correct-payment", x, 0) == nil {
			t.Fatal(n)
		}
	}
	to = 0
	x.Text = " "
	if e.apply("correct-payment", x, 0) == nil {
		t.Fatal("未填更正原因")
	}
	x.Text = "未到账"
	if err := e.apply("correct-payment", x, 0); err != nil {
		t.Fatal(err)
	}
	if e.Members[1].Paid != 0 || e.Members[1].Confirmed {
		t.Fatal("清零未重置")
	}
	if err := e.apply("collect", Input{Value: 1400}, 0); err != nil {
		t.Fatal(err)
	}
	if len(e.Ledger) != 4 || e.Ledger[3].Action != "批量收齐" {
		t.Fatal(e.Ledger)
	}
	if err := e.apply("archive", Input{}, 0); err != nil {
		t.Fatal(err)
	}
	from = 1400
	if e.apply("correct-payment", x, 0) == nil {
		t.Fatal("归档后不能更正")
	}
}
func TestReverseErroneousRefund(t *testing.T) {
	e := Event{Stage: "结算", Members: []Member{{Paid: 1500}}, Bills: []Bill{{Due: []int{1000}}}}
	if err := e.apply("paid", Input{Text: "现金"}, 0); err != nil {
		t.Fatal(err)
	}
	from, to := 1000, 1500
	if err := e.apply("correct-payment", Input{Payment: &to, Previous: &from, Text: "误录退款"}, 0); err != nil {
		t.Fatal(err)
	}
	if e.Ledger[0].Amount != -500 || e.Ledger[1].Amount != 500 {
		t.Fatal("原退款未保留")
	}
}
