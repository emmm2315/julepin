package main

// A separate host-owned walkthrough, loaded only on explicit request.
func exampleParty(code string) Event {
	const date = "2026-12-26T"
	e := Event{Code: code, Title: "五人聚餐 · 示例", Start: date + "18:30", Zone: "大学城南门", Budget: 12000, Stage: "核票", Shops: []Shop{{Name: "山城老巷火锅（大学城店）", Price: 9800}}, Booking: "A08 · 5 位", Example: true}
	for i, name := range []string{"林一", "小明", "小红", "阿杰", "小美"} {
		p := Person{Name: name, Heat: "微辣", Drink: i == 1 || i == 3, Avoid: []string{}}
		if i == 4 {
			p.Leave = date + "20:30"
		}
		e.Members = append(e.Members, Member{Person: p})
	}
	shares := [][]int{{1, 1, 1, 1, 1}, {1, 1, 1, 1, 1}, {1, 0, 1, 0, 1}, {0, 2, 0, 2, 0}, {1, 0, 1, 0, 1}, {1, 1, 1, 1, 0}}
	for i, name := range []string{"三味鸳鸯锅底", "雪花肥牛", "手打黑虎虾滑", "精酿啤酒", "鲜榨西瓜汁", "红糖糍粑"} {
		l := Line{Source: i + 1, Name: name, Kind: "菜品", At: date + []string{"18:40", "18:45", "19:05", "19:10", "19:20", "20:35"}[i], Amount: []int{6800, 11600, 5200, 7600, 3800, 2800}[i], Qty: []int{1, 2, 1, 4, 1, 1}[i], Weights: shares[i]}
		if i == 3 {
			l.Kind = "酒水"
			l.Units = true
		}
		e.Order = append(e.Order, l)
		if i == 3 {
			l.Amount = 7800
		}
		e.Draft.Lines = append(e.Draft.Lines, l)
	}
	e.Draft.Total = 37800
	e.Draft.Minimum = 30000
	e.Draft.Discount = 4000
	e.Draft.Coupon = "满 300 减 40"
	return e
}
