package main

import "testing"

func TestLinkedForms(t *testing.T) {
	const at = "2026-12-26T18:30"
	e := Event{Start: at, Stage: "邀请", Members: []Member{{Person: Person{Name: "小林", Drink: true}}, {Person: Person{Name: "阿杰"}}}}
	if !e.duplicate(" 小林 ", 1) || e.duplicate("小林", 0) {
		t.Fatal("昵称校验")
	}
	r := Reservation{Guests: 1, Arrival: at}
	if _, err := r.summary(e); err == nil {
		t.Fatal("未阻止少订")
	}
	r.Guests = 2
	if _, err := r.summary(e); err != nil {
		t.Fatal(err)
	}
	e.Stage = "核票"
	d := Draft{Lines: []Line{{Name: "菜", At: at, Kind: "菜品", Qty: 1, Amount: 7991, Weights: []int{1, 1}}, {Name: "啤酒", At: at, Kind: "酒水", Qty: 1, Amount: 1900, Weights: []int{1, 0}}}, Total: 9891, Discount: 1000, SeatFee: 200, RoundTo: 100}
	if err := e.apply("receipt", Input{Event: Event{Draft: d}}, 0); err != nil {
		t.Fatal(err)
	}
	changed := d
	changed.Lines = append([]Line{}, d.Lines...)
	changed.Lines[0].Amount++
	changed.Total++
	if e.apply("publish", Input{Event: Event{Draft: changed}}, 0) == nil {
		t.Fatal("绕过核票")
	}
	if err := e.apply("publish", Input{Event: Event{Draft: d}}, 0); err != nil {
		t.Fatal(err)
	}
	b := e.Bills[0]
	if sum(b.Due) != 9200 || b.Rounding != 91 || b.Due[0] != 5446 || b.Due[1] != 3754 {
		t.Fatal(b)
	}
	amount := 1000
	pay := Input{Index: 0, Payment: &amount, Text: "现金"}
	if err := e.apply("paid", pay, 0); err != nil || e.Members[0].Paid != 1000 {
		t.Fatal(err)
	}
	amount = 4447
	if e.apply("paid", pay, 0) == nil || e.Members[0].Paid != 1000 {
		t.Fatal("超收")
	}
	amount = 4446
	if err := e.apply("paid", pay, 0); err != nil {
		t.Fatal(err)
	}
	d.Equal = true
	if err := e.apply("publish", Input{Event: Event{Draft: d}, Text: "改为均分优惠"}, 0); err != nil {
		t.Fatal(err)
	}
	if e.Members[0].Paid != 5446 || e.Members[0].Confirmed || e.Bills[1].Due[0] != 5550 {
		t.Fatal("旧付款复核失败")
	}
	d.Equal = false
	d.Discount = 2000
	if err := e.apply("publish", Input{Event: Event{Draft: d}, Text: "补录优惠"}, 0); err != nil {
		t.Fatal(err)
	}
	amount = 200
	if err := e.apply("paid", pay, 0); err != nil || e.Members[0].Paid != 5246 {
		t.Fatal("部分退款失败", err)
	}
}
func TestBadDraft(t *testing.T) {
	e := Event{Start: "2026-12-26T18:30", Members: make([]Member, 2)}
	d := Draft{Lines: []Line{{At: e.Start, Name: "茶", Qty: 2, Amount: 1000, Units: true, Weights: []int{1, 0}}}, Total: 1000}
	if e.validateReceipt(d) != nil {
		t.Fatal("不完整分配应允许暂存")
	}
	if _, err := e.calculate(d); err == nil {
		t.Fatal("不完整分配不应发布")
	}
	d.Lines[0].Weights = []int{2, 1}
	if e.validateReceipt(d) == nil {
		t.Fatal("超量")
	}
	d.Lines[0].Weights = []int{1, 1}
	d.Discount = 1001
	if e.validateReceipt(d) == nil {
		t.Fatal("超额优惠")
	}
	d.Discount = 500
	d.Minimum = 1500
	if b, err := e.calculate(d); err != nil || b.Saving != 0 {
		t.Fatal("未达门槛", err)
	}
}
