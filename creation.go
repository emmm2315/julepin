package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var errCreationConflict = errors.New("这次创建的内容或浏览器身份已改变，请先到首页核对原聚会")

// A null key preserves old records and clients. The fingerprint is fixed at
// creation, independent of subsequent changes to the live event.
func (r *Record) bindCreation(x Input, session string) error {
	if x.RequestID == "" {
		return nil
	}
	key, err := hex.DecodeString(x.RequestID)
	if err != nil || len(key) != 16 {
		return errors.New("创建请求编号无效，请重新发起")
	}
	id := hex.EncodeToString(key)
	payload, err := json.Marshal(struct {
		Session string
		Example bool
		Info    PartyInfo
		Profile Person
	}{session, x.Example, x.Event.info(), x.Profile})
	if err != nil {
		return err
	}
	digest := sha256.Sum256(payload)
	r.CreationKey = &id
	r.CreationHash = hex.EncodeToString(digest[:])
	return nil
}

// The record and host access are committed in one transaction. PostgreSQL
// resolves simultaneous retries at the unique index, not by title or timing.
func (r *Record) insertOnce(tx *gorm.DB) (bool, error) {
	res := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "creation_key"}}, DoNothing: true}).Create(r)
	if res.Error != nil || res.RowsAffected != 0 {
		return false, res.Error
	}
	var existing Record
	if err := tx.Where("creation_key = ?", *r.CreationKey).First(&existing).Error; err != nil {
		return false, err
	}
	if existing.CreationHash != r.CreationHash {
		return false, errCreationConflict
	}
	*r = existing
	return true, nil
}
