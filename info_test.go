package main

import (
	"errors"
	"testing"
)

func TestInfoThreeWayMerge(t *testing.T) {
	e := Event{Title: "聚餐", Stage: "邀请", Start: "2027-01-02T18:30", Zone: "东门", Budget: 12000, Members: []Member{{Person: Person{Name: "主持人"}}}}
	base := e.info()
	x := Input{Event: e, InfoBase: &base}
	e.Budget = 15000
	x.Note = "校门集合"
	if err := e.apply("info", x, 0); err != nil || e.Budget != 15000 || e.Note != x.Note {
		t.Fatal("不同项丢失", e.info(), err)
	}
	x.Budget = 18000
	x.Title = "新聚餐"
	if !errors.Is(e.apply("info", x, 0), errFormConflict) || e.Budget != 15000 || e.Title != "聚餐" {
		t.Fatal("同字段冲突不可部分写入")
	}
	x.Budget = 15000
	if err := e.apply("info", x, 0); err != nil || e.Title != "新聚餐" {
		t.Fatal("相同改动无需额外确认", err)
	}
	e.Members[0].Leave = "2027-01-02T20:00"
	x.Start = "2027-01-02T20:30"
	if e.apply("info", x, 0) == nil || e.Start != base.Start {
		t.Fatal("合并后仍需检查离场时间")
	}
}
