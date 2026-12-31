package main

import (
	"errors"
	"strings"
)

// PartyInfo is the editable portion of an invitation. Other event changes
// (e.g. a new member) do not change the user's editing baseline.
type PartyInfo struct {
	Title, Zone, Start, Note string
	Budget                   int
}

func (e Event) info() PartyInfo {
	return PartyInfo{e.Title, e.Zone, e.Start, e.Note, e.Budget}
}

func mergeField[T comparable](base, remote T, local *T) bool {
	if *local == base {
		*local = remote
		return true
	}
	return base == remote || *local == remote
}

func (e *Event) updateInfo(x Input) error {
	v := x.Event.info()
	if b := x.InfoBase; b != nil {
		if x.Round != e.Round || !mergeField(b.Title, e.Title, &v.Title) ||
			!mergeField(b.Zone, e.Zone, &v.Zone) || !mergeField(b.Start, e.Start, &v.Start) ||
			!mergeField(b.Budget, e.Budget, &v.Budget) || !mergeField(b.Note, e.Note, &v.Note) {
			return errFormConflict
		}
	}
	if !limit(v.Note, 300) || !valid(v.Title, 16) || !valid(v.Zone, 40) || !date(v.Start) || v.Budget <= 0 || v.Budget > 10000000 {
		return errors.New("请检查聚会名称、商圈、预算和开餐时间")
	}
	for _, m := range e.Members {
		if !m.Person.check(v.Start) {
			return errors.New("开餐时间晚于成员离场时间，请先调整偏好")
		}
	}
	e.Title, e.Zone, e.Start, e.Budget, e.Note = strings.TrimSpace(v.Title), v.Zone, v.Start, v.Budget, v.Note
	return nil
}
