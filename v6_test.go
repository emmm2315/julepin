package main

import "testing"

func TestV6Rounding(t *testing.T) {
	e := Event{Members: make([]Member, 5), Start: "2026-12-26T18:30"}
	d := Draft{Discount: 4000, Total: 37800}
	for i, v := range []int{7380, 8180, 7380, 8180, 6680} {
		w := make([]int, 5)
		w[i] = 1
		d.Lines = append(d.Lines, Line{Name: "餐品", At: e.Start, Qty: 1, Amount: v, Weights: w})
	}
	for lucky := 0; lucky <= 5; lucky++ {
		d.Lucky = lucky
		b, err := e.calculate(d)
		if err != nil || b.Tail != 1 || sum(b.Due) != 33800 || sum(b.Rebate) != 4000 {
			t.Fatal(lucky, b, err)
		}
		if lucky > 0 && b.Adjust[lucky-1] != 1 {
			t.Fatal(b.Adjust)
		}
	}
	d.Lucky = 0
	d.Discount = 3000
	d.SeatFee = 150
	d.RoundTo = 100
	d.Equal = true
	b, err := e.calculate(d)
	if err != nil || sum(b.Due) != 35500 || b.Due[0] != 6920 || b.Rounding != 50 {
		t.Fatal(b, err)
	}
	d.Discount = 4536
	d.SeatFee = 0
	d.RoundTo = 0
	b, err = e.calculate(d)
	if err != nil || sum(b.Due) != 33264 {
		t.Fatal(b, err)
	}
}
func TestDrinkException(t *testing.T) {
	e := Event{Members: make([]Member, 2), Start: "2026-12-26T18:30"}
	l := Line{Name: "啤酒", At: e.Start, Kind: "酒水", Amount: 1900, Qty: 1, Weights: []int{1, 0}, DrinkExceptions: []int{0}}
	d := Draft{Lines: []Line{l}, Total: 1900}
	if _, err := e.calculate(d); err != nil {
		t.Fatal(err)
	}
	if e.Members[0].Drink {
		t.Fatal("不应覆盖个人偏好")
	}
	d.Lines[0].At = "2026-12-26T20:00"
	e.Members[0].Leave = e.Start
	if _, err := e.calculate(d); err == nil {
		t.Fatal("例外不能覆盖离场限制")
	}
}
func TestCollect(t *testing.T) {
	e := Event{Stage: "结算", Members: []Member{{Paid: 50}, {Issue: "核对"}}, Bills: []Bill{{Due: []int{100, 100}}}}
	if e.apply("collect", Input{Value: 150}, 0) == nil {
		t.Fatal("异议未处理")
	}
	e.Members[1].Issue = ""
	if e.apply("collect", Input{Value: 150}, 1) == nil || e.apply("collect", Input{Value: 100}, 0) == nil {
		t.Fatal("身份或金额核对失败")
	}
	if e.apply("collect", Input{Value: 150}, 0) != nil || e.apply("archive", Input{}, 0) != nil {
		t.Fatal("收齐后应可归档")
	}
}
