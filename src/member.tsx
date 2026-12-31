import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { CalendarDays, ChevronRight, MapPin, Soup, Users } from "lucide-react";
import {
  api,
  explain,
  id,
  money,
  photo,
  RequestError,
  type Party,
} from "./shared";
import { Join, MemberProfile } from "./MemberProfile";
import Suggestions from "./Suggestions";
import { Voting } from "./Voting";
import { PersonalBill, Review } from "./PersonalBill";
import "./member.css";

function Venue({ party: e }: { party: Party }) {
  const venue = e.Shops?.[e.Winner];
  if (!venue) return null;
  const absent = e.Members.filter((m) => m.Skipped).map((m) => m.Name);
  return (
    <div className="member-venue">
      <img src={photo(venue)} alt="" />
      <div>
        <strong>{venue.Name}</strong>
        {venue.Place && <p>{venue.Place}</p>}
        {e.Booking && <p>{e.Booking}</p>}
        {!e.Bills?.length && <p>正在{e.Stage}，发布账单后可在此核对。</p>}
        {!!absent.length && <p>{absent.join("、")} 未投票，仍参与就餐。</p>}
      </div>
    </div>
  );
}

function Member() {
  const [party, setParty] = useState<Party>();
  const [busy, setBusy] = useState(false);
  const [err, setError] = useState("");
  const [offline, setOffline] = useState("");
  const [notice, setNotice] = useState("");
  const writing = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const fetchId = useRef(0);
  const m = party?.Members[party.Me];
  const apply = (p: Party) =>
    setParty((old) => (old && old.Revision >= p.Revision ? old : p));

  async function load() {
    const attempt = ++fetchId.current;
    try {
      const p = await api("/" + id);
      if (attempt !== fetchId.current) return;
      apply(p);
      setOffline("");
    } catch (ex) {
      if (attempt !== fetchId.current) return;
      if (ex instanceof RequestError && [403, 404].includes(ex.status))
        setParty(undefined);
      setOffline(explain(ex));
    }
  }
  useEffect(() => {
    if (!id) return;
    load();
    const refresh = () => {
      if (!document.hidden && !writing.current) load();
    };
    const poll = setInterval(refresh, 3500);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      clearInterval(poll);
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    setError("");
    setNotice("");
  }, [party?.Stage]);
  async function send(op: string, body: object = {}) {
    if (writing.current) return false;
    writing.current = true;
    fetchId.current++;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const p = await api(id ? "/" + id + "/" + op : "/join", {
        Revision: party?.Revision,
        Round: party?.Round,
        Version: party?.Bills?.length || 0,
        ...body,
      });
      if (!id) {
        location.replace("/m/" + p.ID);
        return true;
      }
      apply(p);
      setOffline("");
      setNotice(
        op === "confirm"
          ? "已确认第 " + p.Bills?.length + " 版账单"
          : op === "withdraw-transfer"
            ? "已撤回转账标记"
            : op === "dispute"
              ? "已提交异议"
              : "已保存",
      );
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setNotice(""), 2200);
      return true;
    } catch (ex) {
      const status = ex instanceof RequestError ? ex.status : 0;
      if (id && (status === 409 || status === 422)) await load();
      setError((status === 0 ? "本次提交尚未确认。" : "") + explain(ex));
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  const enrolled = !!party && !!m;
  const invitation = party?.Stage === "邀请";
  const hasBill = !!party?.Bills?.length;
  return (
    <>
      <header>
        <div className="wrap bar member-bar">
          <a className="logo" href="/host">
            <i>
              <Soup />
            </i>
            聚乐拼
          </a>
          <a
            className="end"
            href={enrolled && party.Me === 0 ? "/host/" + id : "/host"}
          >
            {enrolled && party.Me === 0 ? "返回工作台" : "我的聚会"}
            <ChevronRight />
          </a>
        </div>
      </header>
      <main
        className={
          "wrap mobile member" +
          (invitation || party?.Stage === "归档" ? " has-pair" : "")
        }
      >
        {(err || offline) && (
          <div role="alert" className="alert">
            <span>{err || offline}</span>
            {id && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError("");
                  load();
                }}
              >
                重试
              </button>
            )}
            {err && (
              <button
                type="button"
                className="x"
                aria-label="关闭提示"
                onClick={() => setError("")}
              >
                ×
              </button>
            )}
          </div>
        )}
        {notice && (
          <div className="toast" role="status">
            {notice}
          </div>
        )}
        {!id ? (
          <Join busy={busy} send={send} />
        ) : !enrolled ? (
          !offline ? (
            <p className="empty" role="status">
              正在加载聚会…
            </p>
          ) : (
            <section>
              <h2>暂时无法打开聚会</h2>
              <p>请检查当前浏览器的参与身份，或使用邀请链接加入。</p>
              <a className="btn full" href="/join">
                邀请码加入
              </a>
            </section>
          )
        ) : (
          <>
            <div className="member-intro">
              <div className="member-heading">
                <h1>{party.Title}</h1>
                <span>{party.Stage}</span>
              </div>
              <div className="member-meta">
                <span>
                  <CalendarDays />
                  {party.Start.replace("T", " ")}
                </span>
                <span>
                  <MapPin />
                  {party.Zone}
                </span>
              </div>
              <div className="member-meta">
                <span>
                  <Users />
                  {m.Name} · {party.Members.length} 人
                </span>
                <span>人均预算 {money(party.Budget)}</span>
              </div>
              {party.Note && <p>{party.Note}</p>}
            </div>
            {invitation && (
              <>
                <div className="member-jump">
                  <a href="#preferences">饮食偏好</a>
                  <a href="#suggestion">
                    提名餐厅
                    <ChevronRight />
                  </a>
                </div>
                <div className="member-grid">
                  <MemberProfile
                    party={party}
                    start={party.Start}
                    busy={busy}
                    send={send}
                  />
                  <Suggestions
                    key="nominate"
                    party={party}
                    send={send}
                    busy={busy}
                  />
                </div>
                <p className="local-action">
                  等待发起人开始投票，页面会自动更新。
                </p>
              </>
            )}
            {party.Stage === "投票" && (
              <Voting key={party.Round} party={party} busy={busy} send={send} />
            )}
            {!["邀请", "投票"].includes(party.Stage) && !hasBill && (
              <Venue party={party} />
            )}
            {party.Stage === "点菜" && (
              <Suggestions key="wish" party={party} send={send} busy={busy} />
            )}
            {hasBill && (
              <>
                <div className="member-grid">
                  <PersonalBill party={party} busy={busy} send={send} />
                  {party.Stage === "归档" && (
                    <Review party={party} busy={busy} send={send} />
                  )}
                </div>
                <Venue party={party} />
              </>
            )}
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("app")!).render(<Member />);
