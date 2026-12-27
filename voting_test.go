package main

import "testing"

func TestSkipAbsentVoter(t *testing.T) {
	e := Event{Stage: "投票", Round: 1, Members: []Member{{Vote: 1}, {}}, Shops: make([]Shop, 2)}
	x := Input{Index: 1, Value: 1, Event: Event{Round: 1}}
	if e.apply("skip", x, 1) == nil {
		t.Fatal("成员不能代理跳过")
	}
	if e.apply("skip", x, 0) != nil || !e.Members[1].Skipped || e.Members[1].Vote != 0 {
		t.Fatal("跳过不得替成员投票")
	}
	if err := e.apply("vote", x, 1); err != nil || e.Members[1].Skipped {
		t.Fatal("成员可自行回到投票", err)
	}
	if e.apply("skip", x, 0) == nil {
		t.Fatal("不能覆盖已投票")
	}
	if e.apply("vote", Input{Event: Event{Round: 1}}, 1) != nil {
		t.Fatal("撤票")
	}
	if e.apply("skip", x, 0) != nil || e.apply("lock", Input{}, 0) != nil || e.Winner != 0 || len(e.Members) != 2 {
		t.Fatal("缺席者仍应保留席位")
	}
}
func TestReopenVoting(t *testing.T) {
	e := Event{Stage: "邀请", Members: make([]Member, 3)}
	shops := []Shop{{Name: "甲", Price: 100}, {Name: "乙", Price: 200}, {Name: "丙", Price: 300}}
	begin := Input{Event: Event{Shops: shops}}
	if err := e.apply("start", begin, 0); err != nil {
		t.Fatal(err)
	}
	e.Members[0].Vote = 1
	e.Members[1].Vote = 2
	e.Members[2].Skipped = true
	if err := e.apply("runoff", Input{}, 0); err != nil || len(e.Shops) != 2 || e.Members[2].Skipped {
		t.Fatal(err)
	}
	if err := e.apply("reopen", Input{}, 0); err != nil || len(e.Shops) != 3 || e.Stage != "邀请" {
		t.Fatal(err)
	}
	if err := e.apply("start", begin, 0); err != nil || e.Round != 3 {
		t.Fatal(err, e.Round)
	}
	if e.apply("vote", Input{Event: Event{Round: 1}, Value: 1}, 2) == nil {
		t.Fatal("不能接收重开前的旧票")
	}
}
