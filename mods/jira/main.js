// Jira: the issues assigned to me that aren't done, grouped by status (in progress first).
// Read-only. Clicking an issue opens it in the browser; clicking a status folds it.
//
// The site comes from your own file, never from this code: ~/.config/herdr-app/jira.json
//   { "site": "https://your-team.atlassian.net" }   (the same file gives spaces-tree's Jira button its keys)
// Credentials come from the macOS Keychain item "herdr-jira":
//   account = Atlassian email, password = API token
//   (https://id.atlassian.com/manage-profile/security/api-tokens).

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, theme, layout, checking, window, readTextFile, appHome } from "herdr";
import { Buffer } from "buffer";

const JIRA_FILE = "jira.json";
const SITE_EXAMPLE = '{ "site": "https://your-team.atlassian.net", "keys": ["ABC"] }';
// The site from the file's text, or null.
function siteOf(text) {
  let c;
  try { c = JSON.parse(text ?? ""); } catch { return null; }
  const site = typeof c?.site === "string" ? c.site.trim().replace(/\/+$/, "") : "";
  return /^https?:\/\/[^\s/]+/.test(site) ? site : null;
}
const JQL = "assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC";
const FIELDS = ["summary", "status", "issuetype", "priority", "updated"];
const KEYCHAIN = "herdr-jira";
const TOKEN_PAGE = "https://id.atlassian.com/manage-profile/security/api-tokens";
// From the clipboard: security's own password prompt stops at 128 characters, and Atlassian tokens are longer.
const SETUP = `security add-generic-password -U -s ${KEYCHAIN} -a <email> -w "$(pbpaste)"`;
const REFRESH_MS = 5 * 60 * 1000; // how often the list is asked again while the window is shown
const TICK_MS = 60 * 1000; // how often the timer looks whether that time has come
const CACHE_KEY = "jira.cache"; // the last good list, so a restart shows it at once
const CATEGORY_RANK = { indeterminate: 0, new: 1 }; // in progress, then to do, then anything else

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, as the shipped sidebar mods do.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

function ago(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

function openUrl(url) {
  exec("open", [url]).catch(() => {});
}

// { email, token } from the Keychain, or null when the item isn't there.
async function credentials() {
  const pw = await exec("security", ["find-generic-password", "-s", KEYCHAIN, "-w"]);
  if (pw.code !== 0) return null;
  const attrs = await exec("security", ["find-generic-password", "-s", KEYCHAIN]);
  const email = /"acct"<blob>="([^"]*)"/.exec(attrs.stdout)?.[1];
  const token = pw.stdout.trim();
  return email && token ? { email, token } : null;
}

async function search({ email, token }, site) {
  const auth = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
  // A rejected token doesn't fail the search: Jira answers it as anonymous, 200 with no issues.
  // /myself does say 401, so ask it first.
  const me = await fetch(`${site}/rest/api/3/myself`, { headers: { Authorization: auth, Accept: "application/json" } });
  if (!me.ok) {
    throw new Error(me.status === 401 || me.status === 403
      ? `인증 실패 (${me.status}): 키체인의 이메일과 토큰을 확인하세요`
      : `Jira ${me.status}`);
  }
  const r = await fetch(`${site}/rest/api/3/search/jql`, {
    method: "POST",
    headers: { Authorization: auth, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ jql: JQL, fields: FIELDS, maxResults: 100 }),
  });
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) throw new Error(`인증 실패 (${r.status}): 키체인의 이메일과 토큰을 확인하세요`);
    let detail = "";
    try {
      const j = JSON.parse(await r.text());
      detail = [...(j.errorMessages ?? []), ...Object.values(j.errors ?? {})].join(" ");
    } catch {}
    throw new Error(`Jira ${r.status}${detail ? `: ${detail}` : ""}`);
  }
  const j = await r.json();
  return {
    issues: (j.issues ?? []).map((i) => ({
      key: i.key,
      summary: i.fields?.summary ?? "",
      status: i.fields?.status?.name ?? "?",
      category: i.fields?.status?.statusCategory?.key ?? "",
      type: i.fields?.issuetype?.name ?? "",
      priority: i.fields?.priority?.name ?? "",
    })),
    more: j.isLast === false || Boolean(j.nextPageToken),
  };
}

// Statuses in category order; within one, the order Jira gave (most recently updated first).
function groups(issues) {
  const by = new Map();
  for (const i of issues) {
    if (!by.has(i.status)) by.set(i.status, { status: i.status, category: i.category, issues: [] });
    by.get(i.status).issues.push(i);
  }
  return [...by.values()].sort((a, b) => (CATEGORY_RANK[a.category] ?? 2) - (CATEGORY_RANK[b.category] ?? 2));
}

export default class Jira extends View {
  init(_props, cx) {
    this.issues = null; // null until the first answer (or the cache)
    this.more = false;
    this.okAt = 0; // last successful fetch
    this.triedAt = 0; // last attempt, successful or not
    this.loading = false;
    this.error = null;
    this.setup = false; // no Keychain item yet
    this.site = null; // from JIRA_FILE
    this.noSite = false; // the file gives no site yet
    this.folded = new Set();
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
      if (cached?.issues) {
        this.issues = cached.issues;
        this.more = Boolean(cached.more);
        this.okAt = cached.at ?? 0;
      }
    } catch {}
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => {
      if (window()?.visible === false) return;
      if (Date.now() - this.triedAt >= REFRESH_MS) this.refresh(cx);
    });
    this.refresh(cx);
  }

  refresh(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        this.site = siteOf(await readTextFile(`${appHome()}/${JIRA_FILE}`).catch(() => null));
        this.noSite = !this.site;
        if (!this.site) {
          this.error = null;
          return;
        }
        const creds = await credentials();
        this.setup = !creds;
        if (!creds) {
          this.error = null;
          return;
        }
        const { issues, more } = await search(creds, this.site);
        this.issues = issues;
        this.more = more;
        this.error = null;
        this.okAt = Date.now();
        localStorage.setItem(CACHE_KEY, JSON.stringify({ issues, more, at: this.okAt }));
      } catch (e) {
        this.error = e?.message ?? String(e);
      } finally {
        this.triedAt = Date.now();
        this.loading = false;
        cx.notify();
      }
    });
  }

  header(t) {
    const count = this.issues?.length;
    return h_flex().h(31).flex_none().pl(16).pr(10).items_center().justify_between().text_size(11.5).text_color(t.dim)
      .child(h_flex().gap(6).items_center()
        .child("Jira")
        .when(count != null && !this.setup && !this.noSite, (el) => el.child(div().text_color(t.muted).child(`${count}${this.more ? "+" : ""}`))))
      .child(div().id("jira-refresh").size(26).flex_none().flex().items_center().justify_center().rounded(6)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(this.okAt ? `Updated ${ago(Date.now() - this.okAt)} · click to refresh` : "Refresh")
        .on_click((_e, cx) => this.refresh(cx))
        .child(this.loading
          ? svg("mods/workspace-chrome/spinner.svg").size(14).spin(900)
          : svg("mods/jira/refresh.svg").size(14)));
  }

  siteNote(t) {
    const path = `${appHome()}/${JIRA_FILE}`;
    return v_flex().px(16).pt(4).gap(8).text_size(11.5).text_color(t.muted)
      .child(div().child(`Jira 사이트가 설정되지 않았습니다. ${path} 파일에 사이트 주소를 적으세요. keys는 세션 이름에서 찾을 프로젝트 키입니다.`))
      .child(div().px(8).py(6).rounded(6).bg(t.hover).text_size(11).text_color(t.foreground).child(SITE_EXAMPLE))
      .child(h_flex().gap(6)
        .child(div().id("jira-site-retry").flex_none().px(7).py(3).rounded(5).text_size(11).text_color(t.foreground).bg(t.raised)
          .cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.refresh(cx)).child("다시 확인")));
  }

  setupNote(t) {
    const button = (id, label, onClick) => div().id(id).flex_none().px(7).py(3).rounded(5)
      .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(onClick).child(label);
    return v_flex().px(16).pt(4).gap(8).text_size(11.5).text_color(t.muted)
      .child(div().child("키체인에 Jira API 토큰이 없습니다. 토큰을 만들어 복사한 뒤, 터미널에서 <email>을 본인 이메일로 바꿔 아래 명령을 실행하세요."))
      .child(div().px(8).py(6).rounded(6).bg(t.hover).text_size(11).text_color(t.foreground).child(SETUP))
      .child(h_flex().gap(6)
        .child(button("jira-token-page", "토큰 만들기", () => openUrl(TOKEN_PAGE)))
        .child(button("jira-copy", "명령 복사", () => {
          exec("sh", ["-c", 'printf %s "$1" | pbcopy', "sh", SETUP]).catch(() => {});
        }))
        .child(button("jira-retry", "다시 확인", (_e, cx) => this.refresh(cx))));
  }

  group(t, g) {
    const folded = this.folded.has(g.status);
    const dot = g.category === "indeterminate" ? (t.working ?? t.accent) : g.category === "new" ? t.dim : t.muted;
    return h_flex().id(`jira-g-${g.status}`).h(24).flex_none().px(8).gap(7).items_center().rounded(6)
      .text_size(11).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => {
        if (folded) this.folded.delete(g.status);
        else this.folded.add(g.status);
        cx.notify();
      })
      .child(div().size(6).flex_none().rounded(3).bg(dot))
      .child(div().flex_1().min_w(0).truncate().child(g.status))
      .child(div().flex_none().child(folded ? `${g.issues.length} ▸` : String(g.issues.length)));
  }

  row(t, i) {
    const tip = [i.key, i.type, i.priority].filter(Boolean).join(" · ");
    return h_flex().id(`jira-${i.key}`).h(26).flex_none().px(8).gap(7).items_center().rounded(7)
      .text_size(12.5).cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(`${tip}\n${i.summary}`)
      .on_click(() => this.site && openUrl(`${this.site}/browse/${i.key}`))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(i.key))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(i.summary));
  }

  list(t) {
    const out = [];
    if (this.error) {
      out.push(div().px(8).pb(6).text_size(11).text_color(t.blocked).child(this.error));
    }
    if (this.issues == null) {
      if (!this.error) out.push(div().px(8).text_size(12).text_color(t.dim).child("불러오는 중…"));
      return out;
    }
    if (this.issues.length === 0) {
      out.push(div().px(8).text_size(12).text_color(t.dim).child("열린 티켓이 없습니다"));
      return out;
    }
    for (const g of groups(this.issues)) {
      out.push(this.group(t, g));
      if (!this.folded.has(g.status)) for (const i of g.issues) out.push(this.row(t, i));
    }
    if (this.more) {
      out.push(div().id("jira-more").h(24).flex_none().px(8).flex().items_center().text_size(11).text_color(t.dim)
        .cursor_pointer().hover((s) => s.text_color(t.foreground))
        .on_click(() => this.site && openUrl(`${this.site}/issues/?jql=${encodeURIComponent(JQL)}`))
        .child("더 있음 · Jira에서 보기"));
    }
    return out;
  }

  rail(t) {
    const count = this.issues?.length;
    return v_flex().size_full().bg(t.chrome).items_center().pt(8)
      .child(div().id("jira-rail").px(4).py(2).rounded(5).text_size(11).text_color(this.error ? t.blocked : t.dim)
        .tooltip(this.noSite ? "Jira: 사이트 설정 없음" : this.setup ? "Jira: 토큰 없음" : `Jira: ${count ?? "?"} open`)
        .child(count != null && !this.setup && !this.noSite ? `J ${count}` : "J"));
  }

  render(_cx) {
    const t = theme();
    if (narrow()) return this.rail(t);
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(this.header(t))
      .child(this.noSite
        ? this.siteNote(t)
        : this.setup
        ? this.setupNote(t)
        : v_flex().id("jira-list").flex_1().min_h(0).px(8).pb(10).overflow_y_scrollbar().children(this.list(t)));
  }
}
