package main

import (
	"crypto/rand"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/gin-gonic/gin"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"io/fs"
	"log"
	"net/http"
	"os"
	"slices"
	"strings"
)

//go:embed dist/*
var web embed.FS

type Record struct {
	ID           uint
	Code         string  `gorm:"uniqueIndex"`
	Data         string  `gorm:"type:jsonb;not null"`
	CreationKey  *string `gorm:"size:32;uniqueIndex"`
	CreationHash string  `gorm:"size:64"`
}
type Access struct {
	RecordID uint   `gorm:"primaryKey;autoIncrement:false"`
	Session  string `gorm:"primaryKey"`
	Seat     int
}

func token(n int) string {
	v := make([]byte, n)
	if _, err := rand.Read(v); err != nil {
		panic(err)
	}
	return hex.EncodeToString(v)
}

type View struct {
	Event
	ID uint
	Me int
}

func view(e Event, id uint, me int) View {
	if me != 0 {
		e.Code = ""
		e.Candidates = nil
		e.Order = nil
		e.Draft = Draft{}
		e.Log = nil
		e.Ledger = nil
		e.Members = slices.Clone(e.Members)
		for i, m := range e.Members {
			if i != me {
				e.Members[i] = Member{Person: Person{Name: m.Name}, Vote: m.Vote, Skipped: m.Skipped, Stars: m.Stars, Review: m.Review}
			}
		}
		e.Bills = slices.Clone(e.Bills)
		for i, b := range e.Bills {
			e.Bills[i] = b.forMember(me)
		}
	}
	return View{e, id, me}
}
func router(db *gorm.DB) *gin.Engine {
	r := gin.New()
	r.Use(gin.Recovery())
	api := r.Group("/api/v1/events")
	api.Use(func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		key, _ := c.Cookie("jlp")
		if len(key) != 64 {
			key = token(32)
			c.SetSameSite(http.SameSiteStrictMode)
			c.SetCookie("jlp", key, 86400*180, "/", "", false, true)
		}
		c.Set("session", fmt.Sprintf("%x", sha256.Sum256([]byte(key))))
		if c.Request.Method == "POST" && c.ContentType() != "application/json" {
			c.AbortWithStatus(415)
		}
	})
	// Set the identity cookie before a first create, even when its POST
	// response is lost and the form has to retry from a fresh page.
	api.GET("/session", func(c *gin.Context) { c.JSON(200, gin.H{"Ready": true}) })
	api.GET("", func(c *gin.Context) {
		var rows []struct {
			ID                        uint
			Seat, People              int
			Title, Stage, Start, Zone string
			Budget                    int
			Example, Voted, Skipped   bool
			Venue, Photo              string
		}
		// List only the current session's summary and vote status. Candidate
		// zero is not the winning venue until voting has actually finished.
		err := db.Table("records").Select(`
			records.id, seat, data->>'Title' AS title, data->>'Stage' AS stage,
			data->>'Start' AS start, data->>'Zone' AS zone, data->>'Budget' AS budget,
			coalesce((data->>'Example')::boolean, false) AS example,
			jsonb_array_length(data->'Members') AS people,
			coalesce((data->'Members'->seat::int->>'Vote')::int, 0) > 0 AS voted,
			coalesce((data->'Members'->seat::int->>'Skipped')::boolean, false) AS skipped,
			CASE WHEN data->>'Stage' NOT IN ('邀请','投票')
				THEN data->'Shops'->((data->>'Winner')::int)->>'Name' END AS venue,
			CASE WHEN data->>'Stage' NOT IN ('邀请','投票')
				THEN data->'Shops'->((data->>'Winner')::int)->>'Photo' END AS photo`).
			Joins("JOIN accesses ON accesses.record_id=records.id").
			Where("session=?", c.GetString("session")).Order("records.id DESC").Scan(&rows).Error
		if err != nil {
			c.JSON(500, gin.H{"error": "读取失败"})
			return
		}
		if rows == nil {
			c.JSON(200, []any{})
			return
		}
		c.JSON(200, rows)
	})
	handle := func(c *gin.Context) {
		var x Input
		x.Profile.Avoid = []string{}
		var result any
		op := c.Param("op")
		if c.Param("id") != "" && (op == "create" || op == "join") {
			c.AbortWithStatus(404)
			return
		}
		session := c.GetString("session")
		if c.Request.Method == "POST" {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 512<<10)
			if c.ShouldBindJSON(&x) != nil {
				c.JSON(400, gin.H{"error": "请检查数字、日期及表单长度"})
				return
			}
			if op == "" {
				op = "create"
				if c.Request.URL.Path == "/api/v1/events/join" {
					op = "join"
				}
			}
		}
		status := 500
		err := db.Transaction(func(tx *gorm.DB) error {
			var row Record
			var e Event
			me := 0
			status = 422
			if op == "create" {
				if err := row.bindCreation(x, session); err != nil {
					return err
				}
			}
			if op == "create" && x.Example {
				row.Code = strings.ToUpper(token(5))
				e = exampleParty(row.Code)
			} else if op == "create" {
				if !limit(x.Note, 300) || !valid(x.Title, 16) || !valid(x.Zone, 40) || x.Budget <= 0 || x.Budget > 10000000 || !date(x.Start) || !x.Profile.check(x.Start) {
					return errors.New("请检查聚会名称、商圈、预算、昵称和时间")
				}
				row.Code = strings.ToUpper(token(5))
				e = Event{Code: row.Code, Title: strings.TrimSpace(x.Title), Start: x.Start, Zone: x.Zone, Budget: x.Budget, Note: x.Note, Stage: "邀请", Members: []Member{{Person: x.Profile}}}
			} else {
				q := tx.Model(&Record{})
				if op != "" && op != "preview" {
					q = q.Clauses(clause.Locking{Strength: "UPDATE"})
				}
				if op == "join" {
					q = q.Where("code=?", strings.ToUpper(strings.TrimSpace(x.Code)))
				} else {
					q = q.Where("id=?", c.Param("id"))
				}
				if dbErr := q.First(&row).Error; dbErr != nil {
					if !errors.Is(dbErr, gorm.ErrRecordNotFound) {
						status = 500
						return dbErr
					}
					status = 404
					return errors.New("聚会不存在，请核对邀请码")
				}
				if err := json.Unmarshal([]byte(row.Data), &e); err != nil {
					status = 500
					return err
				}
				e.upgradeLines()
				e.upgradeReviews()
				var a Access
				res := tx.Where("record_id=? AND session=?", row.ID, session).Limit(1).Find(&a)
				if res.Error != nil {
					status = 500
					return res.Error
				}
				if res.RowsAffected == 0 {
					if op != "join" {
						status = 403
						return errors.New("请先使用邀请码加入聚会")
					}
					if e.Stage != "邀请" || len(e.Members) >= maxMembers {
						return errors.New("邀请已结束或人数已满")
					}
					if !x.Profile.check(e.Start) {
						return errors.New("请填写昵称并核对离场时间")
					}
					if e.duplicate(x.Profile.Name, -1) {
						return errors.New("昵称已被使用，请换一个")
					}
					me = len(e.Members)
					e.Members = append(e.Members, Member{Person: x.Profile})
				} else {
					me = a.Seat
					if op == "" || op == "join" {
						result = view(e, row.ID, me)
						return nil
					}
					// Only the invitation editor can merge stale fields against its
					// own snapshot. The row lock also covers validation and save.
					mergeInfo := op == "info" && x.InfoBase != nil && x.Round == e.Round && x.Revision < e.Revision
					if (me == 0 && x.Revision != e.Revision && !mergeInfo) || (me > 0 && len(e.Bills) != x.Version) {
						status = 409
						return errors.New("数据已变化，请刷新核对后重试")
					}
					if op == "preview" {
						if me != 0 {
							return errors.New("仅发起人可试算")
						}
						b, err := e.calculate(x.Draft)
						result = b
						return err
					}
					if err := e.apply(op, x, me); err != nil {
						if errors.Is(err, errFormConflict) {
							status = 409
						}
						return err
					}
				}
			}
			status = 500
			e.Revision++
			data, err := json.Marshal(e)
			if err != nil {
				return err
			}
			row.Data = string(data)
			if op == "create" && row.CreationKey != nil {
				replay, err := row.insertOnce(tx)
				if err != nil {
					if errors.Is(err, errCreationConflict) {
						status = 409
					}
					return err
				}
				if replay {
					if err := json.Unmarshal([]byte(row.Data), &e); err != nil {
						return err
					}
					e.upgradeLines()
					e.upgradeReviews()
					result = view(e, row.ID, 0)
					return nil
				}
			} else if err := tx.Save(&row).Error; err != nil {
				return err
			}
			if op == "create" || op == "join" {
				if err := tx.Create(&Access{row.ID, session, me}).Error; err != nil {
					return err
				}
			}
			result = view(e, row.ID, me)
			return nil
		})
		if err != nil {
			if status == 500 {
				log.Print(err)
				c.JSON(500, gin.H{"error": "保存失败，请检查服务日志"})
				return
			}
			c.JSON(status, gin.H{"error": err.Error()})
			return
		}
		c.JSON(200, result)
	}
	api.POST("/invitation", func(c *gin.Context) {
		var input struct{ Code string }
		var row Record
		var e Event
		if c.ShouldBindJSON(&input) != nil || len(input.Code) != 10 || db.Where("code=?", strings.ToUpper(input.Code)).First(&row).Error != nil || json.Unmarshal([]byte(row.Data), &e) != nil {
			c.JSON(404, gin.H{"error": "未找到聚会，请核对邀请码"})
			return
		}
		summary := gin.H{"Title": e.Title, "Start": e.Start, "Zone": e.Zone, "Budget": e.Budget, "Stage": e.Stage, "Count": len(e.Members), "Full": len(e.Members) >= maxMembers}
		var access Access
		res := db.Where("record_id=? AND session=?", row.ID, c.GetString("session")).Limit(1).Find(&access)
		if res.Error != nil {
			c.JSON(500, gin.H{"error": "无法核对加入状态，请重试"})
			return
		}
		if res.RowsAffected > 0 {
			summary["ID"], summary["Seat"] = row.ID, access.Seat
		}
		c.JSON(200, summary)
	})
	api.POST("", handle)
	api.POST("/join", handle)
	api.GET("/:id", handle)
	api.POST("/:id/:op", handle)
	root, _ := fs.Sub(web, "dist")
	files := http.FileServer(http.FS(root))
	r.NoRoute(func(c *gin.Context) {
		p := c.Request.URL.Path
		if strings.HasPrefix(p, "/api/") {
			c.JSON(404, gin.H{"error": "接口不存在"})
			return
		}
		if p == "/" || strings.HasPrefix(p, "/host") || strings.HasPrefix(p, "/m/") || p == "/join" {
			data, _ := fs.ReadFile(root, "index.html")
			c.Data(200, "text/html; charset=utf-8", data)
			return
		}
		files.ServeHTTP(c.Writer, c.Request)
	})
	return r
}
func main() {
	if _, err := web.ReadFile("dist/index.html"); err != nil {
		log.Fatal("缺少网页资源，请先运行 npm run build 再构建 Go 程序")
	}
	dsn := os.Getenv("JULEPIN_DSN")
	if dsn == "" {
		log.Fatal("JULEPIN_DSN required")
	}
	db, err := gorm.Open(postgres.Open(dsn))
	if err != nil {
		log.Fatal(err)
	}
	if err = db.AutoMigrate(&Record{}, &Access{}); err != nil {
		log.Fatal(err)
	}
	gin.SetMode(gin.ReleaseMode)
	addr := os.Getenv("JULEPIN_ADDR")
	if addr == "" {
		addr = "127.0.0.1:18681"
	}
	log.Print("http://", addr)
	log.Fatal(router(db).Run(addr))
}
