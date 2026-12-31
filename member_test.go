package main

import (
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
)

func memberEvent(t *testing.T) Event {
	t.Helper()
	const at = "2026-12-30T19:00"
	e := Event{Stage: "结算", Start: at, Members: []Member{
		{Person: Person{Name: "林一", Note: "个人偏好"}},
		{Person: Person{Name: "小雪"}},
		{Person: Person{Name: "阿杰"}},
	}}
	d := Draft{Total: 5000, SeatFee: 200, Lines: []Line{
		{Name: "仅发起人的菜", Amount: 1000, At: at, Qty: 1, Weights: []int{1, 0, 0}},
		{Name: "拼盘", Amount: 2000, At: at, Qty: 2, Weights: []int{1, 1, 0}, Note: "点菜备注"},
		{Name: "拼盘", Amount: 2000, At: at, Qty: 2, Weights: []int{0, 1, 0}},
	}}
	b, err := e.calculate(d)
	if err != nil {
		t.Fatal(err)
	}
	e.Bills = []Bill{b, b}
	e.Draft = d
	return e
}

func TestMemberProjectionIsPrivateAndDoesNotMutate(t *testing.T) {
	e := memberEvent(t)
	before, _ := json.Marshal(e)
	v := view(e, 7, 1)
	raw, _ := json.Marshal(v)
	for _, text := range []string{"仅发起人的菜", "个人偏好", "点菜备注"} {
		if strings.Contains(string(raw), text) {
			t.Fatalf("非本人数据泄露 %s", text)
		}
	}
	for _, b := range v.Bills {
		if len(b.Lines) != 3 || b.Lines[0].Name != "" || b.Lines[1].Name != "拼盘" || b.Shares[1][1] != 1000 || b.Due[0] != 0 || b.Lines[1].Weights[0] != 0 {
			t.Fatal("行号或个人金额不符", b)
		}
	}
	empty := view(e, 7, 2)
	if empty.Bills[1].Due[2] != 200 || empty.Bills[1].Lines[2].Name != "" {
		t.Fatal("只付餐位费的成员看到了别人的消费")
	}
	after, _ := json.Marshal(e)
	if string(after) != string(before) {
		t.Fatal("成员视图改写了发起人数据")
	}
}

func TestSameTotalRequiresReviewOfChangedItems(t *testing.T) {
	e := memberEvent(t)
	for i := range e.Members {
		e.Members[i].Confirmed = true
	}
	e.Members[1].Reported = 3200
	e.Members[0].Paid = 1500
	d := e.Draft
	d.Lines = slices.Clone(d.Lines)
	d.Lines[1].Weights, d.Lines[2].Weights = d.Lines[2].Weights, d.Lines[1].Weights
	if err := e.apply("publish", Input{Event: Event{Draft: d}, Text: "同价商品分摊调整"}, 0); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(e.Bills[1].Due, e.Bills[2].Due) {
		t.Fatal("用例需要各人总额一致")
	}
	if e.Members[0].Confirmed || e.Members[1].Confirmed || !e.Members[2].Confirmed {
		t.Fatal("只需复核明细有变化的成员")
	}
	if e.Members[1].Reported != 3200 || e.Members[0].Paid != 1500 {
		t.Fatal("不应删改已有收款与转账记录")
	}
}

func TestPersonalDisputes(t *testing.T) {
	e := memberEvent(t)
	if e.apply("dispute", Input{Index: 0, Text: "不是我的"}, 1) == nil || e.apply("dispute", Input{Target: "unknown", Text: "test"}, 1) == nil {
		t.Fatal("不可选未消费的菜品或无效类别")
	}
	if err := e.apply("dispute", Input{Index: 2, Text: "少吃了一份"}, 1); err != nil || !strings.Contains(e.Members[1].Issue, "第 3 行 拼盘 · 个人 20.00 元") {
		t.Fatal(err, e.Members[1].Issue)
	}
	for key, label := range map[string]string{"service": "餐位及附加费 · 2.00 元", "rebate": "优惠及抹零", "total": "个人应付 · 2.00 元"} {
		if err := e.apply("dispute", Input{Target: key, Text: "再核对一下"}, 2); err != nil || !strings.Contains(e.Members[2].Issue, label) {
			t.Fatal(err, e.Members[2].Issue)
		}
		if e.apply("collect", Input{Value: 5600}, 0) == nil {
			t.Fatal("异议未处理")
		}
		if err := e.apply("resolve", Input{Text: "已经复核", Index: 2}, 0); err != nil {
			t.Fatal(err)
		}
	}
}

func TestReportAndWithdrawOnCurrentBalance(t *testing.T) {
	e := memberEvent(t)
	zero, partial := 0, 300
	p := &e.Members[1]
	if e.apply("transfer", Input{Text: "微信", Previous: &zero}, 1) != nil || p.Reported != 3200 || p.Paid != 0 {
		t.Fatal("自报时写入了实收")
	}
	cancel := Input{Previous: &zero, Value: 3200}
	if e.apply("withdraw-transfer", cancel, 2) == nil {
		t.Fatal("只能撤回本人的标记")
	}
	if err := e.apply("withdraw-transfer", cancel, 1); err != nil || p.Reported != 0 || p.Method != "" || len(e.Ledger) != 0 {
		t.Fatal(err, p)
	}
	if e.apply("withdraw-transfer", cancel, 1) == nil {
		t.Fatal("不允许重复撤回")
	}
	if err := e.apply("paid", Input{Index: 1, Payment: &partial, Text: "现金"}, 0); err != nil {
		t.Fatal(err)
	}
	if e.apply("transfer", Input{Text: "微信", Previous: &zero}, 1) == nil || e.apply("transfer", Input{Text: "微信"}, 1) == nil || p.Reported != 0 {
		t.Fatal("旧余额标记未拦截")
	}
	if err := e.apply("transfer", Input{Text: "微信", Previous: &partial}, 1); err != nil {
		t.Fatal(err)
	}
	if e.apply("withdraw-transfer", cancel, 1) == nil || e.apply("paid", Input{Index: 1, Text: "微信"}, 0) != nil || p.Reported != 0 {
		t.Fatal("转账状态不同步")
	}
	if e.apply("withdraw-transfer", Input{Previous: &p.Paid, Value: 3200}, 1) == nil || p.Paid != 3200 || len(e.Ledger) != 2 {
		t.Fatal("已收流水不可撤销")
	}
}

func TestIndependentFormVersions(t *testing.T) {
	e := memberEvent(t)
	e.Stage = "邀请"
	zero, one := 0, 1
	change := Input{Profile: Person{Name: "新昵称"}, FormVersion: &zero}
	if err := e.apply("preferences", change, 1); err != nil {
		t.Fatal(err)
	}
	change.Profile.Name = "另一页"
	if !errors.Is(e.apply("preferences", change, 1), errFormConflict) || e.Members[1].Name != "新昵称" {
		t.Fatal("交叉覆盖个人资料")
	}
	shop := Input{Event: Event{Shops: []Shop{{Name: "南门", Price: 4200}}}, FormVersion: &zero}
	if err := e.apply("nominate", shop, 1); err != nil {
		t.Fatal(err)
	}
	if !errors.Is(e.apply("nominate", shop, 1), errFormConflict) {
		t.Fatal("重复提交")
	}
	change.FormVersion = &one
	if err := e.apply("preferences", change, 1); err != nil {
		t.Fatal(err)
	}
	if e.Members[1].Edits["nominate"] != 1 || e.Members[1].Edits["preferences"] != 2 || len(e.Members[0].Edits) != 0 {
		t.Fatal("表单版本相互影响")
	}
}

func TestWishValidatesEstimatedSubtotal(t *testing.T) {
	e := memberEvent(t)
	e.Stage = "点菜"
	x := Input{Event: Event{Order: []Line{{Name: "拼盘", Kind: "菜品", Qty: 2, Amount: 6000000}}}}
	if e.apply("wish", x, 1) == nil || e.Members[1].Wish != nil {
		t.Fatal("总价超限")
	}
	x.Order[0].Amount = 0
	if e.apply("wish", x, 1) != nil || e.Members[1].Wish.Qty != 2 {
		t.Fatal("允许省略单价")
	}
	x.Order[0].Kind = "无效分类"
	if e.apply("wish", x, 1) == nil || e.Members[1].Edits["wish"] != 1 {
		t.Fatal("无效心愿不应生效")
	}
}

func TestPaidRevisionRequiresPersonalReview(t *testing.T) {
	e := memberEvent(t)
	if err := e.apply("collect", Input{Value: 5600}, 0); err != nil {
		t.Fatal(err)
	}
	d := e.Draft
	d.Lines = slices.Clone(d.Lines)
	d.Lines[1].Weights, d.Lines[2].Weights = d.Lines[2].Weights, d.Lines[1].Weights
	if err := e.apply("publish", Input{Event: Event{Draft: d}, Text: "修订"}, 0); err != nil {
		t.Fatal(err)
	}
	if e.Members[0].NeedsReview || !e.Members[1].NeedsReview || e.Members[2].NeedsReview {
		t.Fatal("复核范围错误")
	}
	if e.apply("archive", Input{}, 0) == nil {
		t.Fatal("未复核不能归档")
	}
	legacy := e
	legacy.Members = slices.Clone(e.Members)
	legacy.ReviewTracking = false
	legacy.Members[1].NeedsReview = false
	legacy.upgradeReviews()
	if !legacy.Members[1].NeedsReview {
		t.Fatal("旧版待核账单")
	}
	legacy.Members[1].NeedsReview = false
	legacy.upgradeReviews()
	if legacy.Members[1].NeedsReview {
		t.Fatal("不能反复升级")
	}
	e.recordPayment(1, 3000, "更正", "误收")
	e.recordPayment(1, 3200, "收款", "补收")
	if e.Members[1].Confirmed || !e.Members[1].NeedsReview {
		t.Fatal("更正金额不能代替复核")
	}
	if e.apply("confirm", Input{}, 2) != nil || e.apply("archive", Input{}, 0) == nil {
		t.Fatal("他人确认不应清除复核")
	}
	if e.apply("confirm", Input{}, 1) != nil || e.Members[1].NeedsReview || !e.Members[1].Confirmed || e.apply("archive", Input{}, 0) != nil {
		t.Fatal("本人复核后可归档")
	}
	if len(e.Ledger) != 5 || e.Members[1].Paid != 3200 {
		t.Fatal("复核不应产生新的收款")
	}
}

func TestExampleAndArchiveNeverWaitForSimulatedReviews(t *testing.T) {
	for _, archived := range []bool{false, true} {
		e := memberEvent(t)
		e.Example = !archived
		if archived {
			e.Stage = "归档"
		}
		e.Bills[1].Service = slices.Clone(e.Bills[1].Service)
		e.Bills[1].Service[1]++
		e.upgradeReviews()
		if e.Members[1].NeedsReview {
			t.Fatal("不能锁住演示或已归档聚会")
		}
		if !archived {
			e.trackReviews(e.Bills[0], e.Bills[1])
			if e.Members[1].NeedsReview {
				t.Fatal("模拟成员无登录会话")
			}
		}
	}
}
