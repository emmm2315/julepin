package main

import "testing"

func TestCreationIdentity(t *testing.T) {
	x := Input{Event: Event{Title: "聚会", Budget: 9000}, Profile: Person{Name: "小林"}}
	var old Record
	if err := old.bindCreation(x, "legacy"); err != nil || old.CreationKey != nil {
		t.Fatal("旧版兼容", err)
	}
	for _, id := range []string{"123", "not a valid request identifier!!"} {
		x.RequestID = id
		if old.bindCreation(x, "a") == nil {
			t.Fatal("无效编号")
		}
	}
	x.RequestID = "f0123456789abcdef0123456789abcde"
	var a, b, c, d Record
	if a.bindCreation(x, "a") != nil || b.bindCreation(x, "a") != nil || c.bindCreation(x, "b") != nil {
		t.Fatal("有效请求编号")
	}
	x.Profile.Drink = true
	if err := d.bindCreation(x, "a"); err != nil {
		t.Fatal(err)
	}
	if *a.CreationKey != x.RequestID || a.CreationHash == "" || a.CreationHash != b.CreationHash || a.CreationHash == c.CreationHash || a.CreationHash == d.CreationHash {
		t.Fatal("版本或身份绑定错误")
	}
}
