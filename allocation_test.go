package main

import (
	"math/rand"
	"slices"
	"testing"
)

func TestBillingMatrix(t *testing.T) {
	rng := rand.New(rand.NewSource(1230))
	counts, rows := 0, 0
	for _, n := range []int{2, 3, 5, 8, 12, 50} {
		e := Event{Start: "2026-12-30T18:30", Members: make([]Member, n)}
		for _, size := range []int{1, 6, 30, 100} {
			var d Draft
			for k := 0; k < size; k++ {
				w := make([]int, n)
				amt := 10000 + rng.Intn(79000)
				qty := 0
				for i := range w {
					if k%2 == 0 {
						w[i] = 1
					} else {
						w[i] = rng.Intn(5)
					}
					qty += w[i]
				}
				if qty == 0 {
					w[0] = 1
					qty = 1
				}
				if k%2 == 0 {
					qty = 1
				}
				d.Lines = append(d.Lines, Line{Name: "测试餐品", Kind: "菜品", At: e.Start, Qty: qty, Amount: amt, Units: k%2 == 1, Weights: w})
				d.Total += amt
			}
			d.Discount = d.Total / 9
			d.SeatFee = 150
			d.Fee = 137
			for _, equal := range []bool{false, true} {
				d.Equal = equal
				for _, step := range []int{0, 10, 100} {
					d.RoundTo = step
					for _, lucky := range []int{0, 1, n} {
						d.Lucky = lucky
						for _, min := range []int{d.Total, d.Total + 1} {
							d.Minimum = min
							for _, start := range []int{0, n} {
								d.ExtraTo = start
								b, err := e.calculate(d)
								if err != nil {
									t.Fatalf("n=%d len=%d: %v", n, size, err)
								}
								expected := d.Total + d.Fee + n*d.SeatFee
								saved := 0
								if d.Total >= min {
									saved = d.Discount
								}
								expected -= saved
								round := 0
								if step != 0 {
									round = expected % step
									expected -= round
								}
								all, fees, discount := 0, 0, 0
								for j, x := range b.Due {
									if x < 0 {
										t.Fatal("negative personal due")
									}
									gross := 0
									for _, s := range b.Shares {
										gross += s[j]
									}
									if x != gross+b.Service[j]-b.Rebate[j] {
										t.Fatal("member reconstruction")
									}
									all += x
									fees += b.Service[j]
									discount += b.Rebate[j]
								}
								if all != expected || fees != d.Fee+n*d.SeatFee || discount != saved+round {
									t.Fatal("bill total", b)
								}
								for k, s := range b.Shares {
									row, den := 0, 0
									for _, w := range d.Lines[k].Weights {
										den += w
									}
									for j, p := range s {
										row += p
										units := d.Lines[k].Amount * d.Lines[k].Weights[j]
										if p < units/den || p > (units+den-1)/den {
											t.Fatal("rounding outside floor/ceil")
										}
									}
									if row != d.Lines[k].Amount {
										t.Fatal("row not conserved")
									}
									rows++
								}
								counts++
							}
						}
					}
				}
			}
		}
	}
	if counts != 1728 || rows != 59184 {
		t.Fatal(counts, rows)
	}
	t.Logf("%d 组账单，%d 行", counts, rows)
}

func TestLineRoundingRotation(t *testing.T) {
	for _, n := range []int{2, 3, 5, 8, 12, 50} {
		e := Event{Start: "2026-12-30T18:30", Members: make([]Member, n)}
		w := make([]int, n)
		for i := range w {
			w[i] = 1
		}
		var d Draft
		for k := 1; k <= 100; k++ {
			amount := 1000
			if n != 3 {
				amount += k % 9
			}
			d.Lines = append(d.Lines, Line{Name: "小菜", Kind: "菜品", At: e.Start, Qty: 1, Amount: amount, Weights: w})
			d.Total += amount
			b, err := e.calculate(d)
			if err != nil || slices.Max(b.Due)-slices.Min(b.Due) > 1 || sum(b.Due) != d.Total {
				t.Fatalf("n=%d rows=%d due=%v error=%v", n, k, b.Due, err)
			}
			if n == 3 && (k == 3 || k == 6 || k == 30) {
				t.Logf("%d 道菜，应付（分）%v", k, b.Due)
			}
		}
	}
}
func TestRemaindersUseOnlyTiedSeats(t *testing.T) {
	turns := make(tieTurns)
	for i, x := range []struct {
		v         int
		w, expect []int
	}{
		{1000, []int{1, 1, 1, 0}, []int{334, 333, 333, 0}},
		{1000, []int{0, 1, 1, 1}, []int{0, 334, 333, 333}},
		{500, []int{1, 1, 1, 0}, []int{166, 167, 167, 0}},
		{1000, []int{0, 1, 1, 1}, []int{0, 333, 334, 333}},
		{2, []int{2, 1, 1, 1}, []int{1, 0, 0, 1}},
		{2, []int{2, 1, 1, 1}, []int{1, 1, 0, 0}},
	} {
		if got := distribute(x.v, x.w, 0, turns); !slices.Equal(got, x.expect) {
			t.Fatalf("row=%d got=%v want=%v", i, got, x.expect)
		}
	}
	for i := 0; i < 3; i++ {
		if v := distribute(1000, []int{1, 1, 1}, 2, nil); !slices.Equal(v, []int{333, 333, 334}) {
			t.Fatal("指定优先人", v)
		}
	}
}
