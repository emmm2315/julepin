package main

import "testing"

func TestOffsetAndReceiptConfirmation(t *testing.T) {
	e := exampleParty("demo")
	d := e.Draft
	d.Lines = append([]Line(nil), d.Lines...)
	d.Lines[0].Amount -= 200
	x := Input{Event: Event{Draft: d}}
	if e.apply("receipt", x, 0) == nil || e.Stage != "核票" {
		t.Fatal("两处错价抵消不应直接通过")
	}
	x.AcceptChanges = true
	if err := e.apply("receipt", x, 0); err != nil || len(e.Log) != 1 {
		t.Fatal("允许实付差异并保留记录", err)
	}
	if err := e.apply("recheck", x, 0); err != nil {
		t.Fatal(err)
	}
	x.AcceptChanges = false
	if e.apply("receipt", x, 0) == nil {
		t.Fatal("重新核票必须复核差异")
	}
	d.Lines[0].Amount += 200
	d.Lines[3].Amount -= 200
	if err := e.apply("receipt", x, 0); err != nil {
		t.Fatal(err)
	}
}
func TestStableReceiptRows(t *testing.T) {
	a := Line{At: "2026-12-27T18:30", Kind: "菜品", Name: "拼盘", Qty: 1, Amount: 2800}
	b := a
	b.Amount = 4200
	e := Event{Order: []Line{a, b}, Draft: Draft{Lines: []Line{a, b}}}
	e.upgradeLines()
	d := e.Draft
	if d.Lines[0].Source != 1 || d.Lines[1].Source != 2 {
		t.Fatal("旧数据映射失败")
	}
	d.Lines[0], d.Lines[1] = d.Lines[1], d.Lines[0]
	if err := e.reviewTicket(d, false); err != nil {
		t.Fatal(err)
	}
	d.Lines[1].Source = 2
	if e.reviewTicket(d, true) == nil {
		t.Fatal("重复来源")
	}
	d.Lines[1].Source = 0
	if e.reviewTicket(d, false) == nil {
		t.Fatal("移除与新增必须复核")
	}
}
