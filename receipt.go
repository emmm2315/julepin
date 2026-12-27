package main

import (
	"errors"
	"fmt"
	"strings"
)

// Source is the one-based position in the immutable reference order. Zero
// denotes a manual addition. The editable receipt can be reordered freely.
func (e *Event) numberOrder() {
	for i := range e.Order {
		e.Order[i].Source = i + 1
	}
}

// Only upgrade records saved before the order had stable line identities.
// Consume each match once, even for identical names and times.
func (e *Event) upgradeLines() {
	if len(e.Order) == 0 || e.Order[0].Source != 0 {
		return
	}
	e.numberOrder()
	used := make([]bool, len(e.Order))
	for i, l := range e.Draft.Lines {
		for j, o := range e.Order {
			if !used[j] && o.Name == l.Name && o.At == l.At {
				e.Draft.Lines[i].Source = j + 1
				used[j] = true
				break
			}
		}
	}
}

func (e Event) reference(sample bool) []Line {
	if !sample || e.Example {
		return e.Order
	}
	rows := exampleParty("").Order
	for i := range rows {
		rows[i].At = e.Start
		if rows[i].Kind != "酒水" {
			rows[i].Kind = "菜品"
		}
	}
	return rows
}

func lineSummary(l Line) string {
	return fmt.Sprintf("%s × %d（%s，%s）%.2f 元", l.Name, l.Qty, l.Kind, l.At, float64(l.Amount)/100)
}
func sameItem(a, b Line) bool {
	return a.Name == b.Name && a.Kind == b.Kind && a.At == b.At && a.Qty == b.Qty && a.Amount == b.Amount
}

func (e *Event) reviewTicket(d Draft, accepted bool) error {
	origin := e.reference(d.Sample)
	if len(origin) == 0 {
		return nil
	}
	used := make([]bool, len(origin))
	var changes []string
	for _, l := range d.Lines {
		if l.Source == 0 {
			changes = append(changes, "新增 "+lineSummary(l))
			continue
		}
		j := l.Source - 1
		if j < 0 || j >= len(origin) || used[j] {
			return errors.New("原单行号无效或重复，请重新核对")
		}
		used[j] = true
		if !sameItem(l, origin[j]) {
			changes = append(changes, fmt.Sprintf("第 %d 行 %s → %s", j+1, lineSummary(origin[j]), lineSummary(l)))
		}
	}
	for j, l := range origin {
		if !used[j] {
			changes = append(changes, "移除 "+lineSummary(l))
		}
	}
	if len(changes) == 0 {
		return nil
	}
	if !accepted {
		return fmt.Errorf("合计相符，仍有 %d 项差异。请逐项核对后再分账", len(changes))
	}
	e.Log = append(e.Log, "已确认小票差异 · "+strings.Join(changes, "；"))
	return nil
}
