package main

import "testing"

func TestOriginalBill(t *testing.T) {
	e := Event{Stage: "分账", Start: "2026-12-26T18:30", Members: make([]Member, 5)}
	e.Members[1].Drink = true
	e.Members[3].Drink = true
	d := Draft{Total: 37800, Discount: 4000}
	for i, w := range [][]int{{1, 1, 1, 1, 1}, {1, 1, 1, 1, 1}, {1, 0, 1, 0, 1}, {0, 1, 0, 1, 0}, {1, 0, 1, 0, 1}, {1, 1, 1, 1, 0}} {
		d.Lines = append(d.Lines, Line{Name: "明细", Amount: []int{6800, 11600, 5200, 7600, 3800, 2800}[i], Qty: 1, Weights: w, At: e.Start})
	}
	l := &d.Lines[3]
	l.Kind = "酒水"
	l.Qty = 4
	b, err := e.calculate(d)
	if err != nil || sum(b.Due) != 33800 || b.Due[3] != 7315 || b.Due[1] != 7314 {
		t.Fatal(b.Due, err)
	}
	l.Units = true
	l.Weights = []int{0, 3, 0, 1, 0}
	b, err = e.calculate(d)
	if err != nil || b.Shares[3][1] != 5700 || b.Shares[3][3] != 1900 {
		t.Fatal(b.Shares, err)
	}
	l.Weights = []int{0, 4, 0, 0, 0}
	b, err = e.calculate(d)
	if err != nil || sum(b.Due) != 33800 || b.Due[3] != 3917 || b.Due[1] != 10712 {
		t.Fatal(b.Due, err)
	}
	l.Weights = []int{1, 3, 0, 0, 0}
	if _, err = e.calculate(d); err == nil {
		t.Fatal("酒水错误")
	}
	l.Weights = []int{0, 3, 0, 0, 0}
	if _, err = e.calculate(d); err == nil {
		t.Fatal("数量错误")
	}
	l.Weights = []int{0, 4, 0, 0, 0}
	e.Members[1].Leave = e.Start
	l.At = "2026-12-26T18:31"
	if _, err = e.calculate(d); err == nil {
		t.Fatal("离场错误")
	}
}
func TestRunoff(t *testing.T) {
	e := Event{Stage: "投票", Members: []Member{{Vote: 1}, {Vote: 2}}, Shops: make([]Shop, 3), Round: 1}
	if e.apply("lock", Input{}, 0) == nil || e.apply("runoff", Input{}, 1) == nil {
		t.Fatal("平票或越权")
	}
	if e.apply("runoff", Input{}, 0) != nil || len(e.Shops) != 2 || e.Round != 2 || e.Members[1].Vote != 0 {
		t.Fatal("加赛")
	}
	if e.apply("vote", Input{Event: Event{Round: 1}, Value: 1}, 1) == nil {
		t.Fatal("旧投票")
	}
}
func TestBalance(t *testing.T) {
	e := Event{Stage: "结算", Members: []Member{{Paid: 90}, {Paid: 110}}, Bills: []Bill{{Due: []int{100, 100}}}}
	if e.apply("archive", Input{}, 0) == nil {
		t.Fatal("差额未清")
	}
	for i := range e.Members {
		if err := e.apply("paid", Input{Index: i, Text: "现金"}, 0); err != nil {
			t.Fatal(err)
		}
	}
	if e.apply("archive", Input{}, 0) != nil || e.apply("paid", Input{Text: "现金"}, 0) == nil {
		t.Fatal("归档锁定")
	}
}
