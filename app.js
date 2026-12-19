// ============================================================
// 사이트의 공통 동작입니다: 날짜 계산, 저장, 첫 화면, 팀에 들어오기, 여섯 번의 목록.
// 내용은 data.js, 회차를 진행하는 화면은 play.js, 인증서는 certificate.js 에 있습니다.
// ============================================================

// 지금 들어와 있는 참가자: 팀, 이름, 회차별로 남긴 것(answers), 마친 회차(done), 인증서 승인 여부, 진행 위치(play)
let current = null;

// ---------- 날짜 ----------

// 오늘 날짜를 한국 시간 기준 "2026-12-05" 같은 글자로 돌려줍니다
function todayKST() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

// "2026-12-14" 를 "12월 14일(월)" 처럼 읽기 쉬운 글자로 바꿉니다
function formatDate(dateText) {
  const [year, month, day] = dateText.split("-").map(Number);
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  return `${month}월 ${day}일(${weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]})`;
}

// 날짜에 며칠을 더한 날짜를 "2026-12-31" 꼴로 돌려줍니다
function addDays(dateText, days) {
  const [year, month, day] = dateText.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

// 두 날짜 사이가 며칠인지 셉니다 (뒤 날짜 - 앞 날짜)
function daysBetween(fromText, toText) {
  return Math.round((Date.parse(toText) - Date.parse(fromText)) / 86400000);
}

// ---------- 공통 ----------

// 글자를 화면에 안전하게 넣기 위해 특수 문자를 바꿉니다
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

// 지금 모집 중인 기수와 마감일: data.js 의 rounds 에서 오늘이 마감 전인 첫 기수를 고릅니다
// 모두 지났으면 마지막 기수에서 지난 달 수만큼 더한 기수, 마감은 이번 달의 마지막 날입니다
function currentRound() {
  const today = todayKST();
  const open = SITE.rounds.find((round) => today <= round.until);
  if (open) return open;
  const last = SITE.rounds[SITE.rounds.length - 1];
  const [lastYear, lastMonth] = last.until.split("-").map(Number);
  const [year, month] = today.split("-").map(Number);
  return { no: last.no + (year - lastYear) * 12 + (month - lastMonth), until: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) };
}

// 이번 모집의 마감일
function recruitUntil() {
  return currentRound().until;
}

// 기록의 벽: 해 본 일을 누르면 표시하고, 모두 몇 개인지 아래 글에서 알려 줍니다. 어디에도 저장하지 않습니다
function setupWall() {
  const tally = document.getElementById("tally");
  const first = tally.textContent;
  const figures = [...document.querySelectorAll(".wall figure")];
  figures.forEach((figure) => {
    const text = figure.querySelector("figcaption").textContent;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "did";
    button.setAttribute("aria-label", `${text}. 나도 그래요`);
    button.setAttribute("aria-pressed", "false");
    button.innerHTML = "<span>나도 그래요</span>";
    button.addEventListener("click", () => {
      button.setAttribute("aria-pressed", String(figure.classList.toggle("mine")));
      const count = figures.filter((item) => item.classList.contains("mine")).length;
      tally.textContent = count ? `${count}개를 고르셨네요. 처음 듣는 두 사람이라면 무엇을 물어볼까요? 셋 중 나만 해 본 일은 희귀 경험 카드가 되어 인증서에 들어갑니다.` : first;
      renderDraft();
    });
    figure.append(button);
  });
}

// 맛보기: '둘 중 하나' 세 문제를 고르면 성향이 정해지고, ‘21일 뒤의 나’의 빈칸이 채워집니다. 어디에도 저장하지 않습니다
// 문제는 첫날과 같은 것입니다. 첫 문제는 몸풀기이고, 뒤의 두 문제(여행 계획, 먼저 말 걸기)로 성향을 정합니다
const TASTE = [6, 1, 10];
const tastePicks = [];

function setupTaste() {
  const game = document.getElementById("taste-game");
  const at = tastePicks.length;
  // 새로 그려도 키보드로 누르던 자리를 잃지 않게 합니다
  const focused = game.contains(document.activeElement);
  if (at < TASTE.length) {
    game.innerHTML = `<div class="versus">${PAIRS[TASTE[at]].map((text, i) => `<button type="button" data-pick="${i}">${text}</button>`).join("")}</div><p class="hint">${at + 1} / ${TASTE.length}</p>`;
    game.querySelectorAll("[data-pick]").forEach((button) => button.addEventListener("click", () => { tastePicks.push(Number(button.dataset.pick)); setupTaste(); }));
  } else {
    const kind = tasteKind();
    track("taste_done", { kind });
    game.innerHTML = `<div class="card"><p class="card-note">지금 고른 답으로는</p><p class="big">${kind}</p><p>${KINDS[kind]}</p></div>
      <p>여기까지가 내가 고른 나입니다. 나머지 칸은 혼자서는 채울 수 없습니다. 모임에서는 열두 문제로 다시 정합니다.</p><button type="button" class="text-button" data-again>다시 고르기</button>`;
    game.querySelector("[data-again]").addEventListener("click", () => { tastePicks.length = 0; setupTaste(); });
  }
  if (focused) game.querySelector("button").focus({ preventScroll: true });
  renderDraft();
}

// 맛보기의 답 두 개로 성향 카드를 정합니다 (모임에서는 열두 문제로 다시 정합니다)
function tasteKind() {
  const [, travel, talk] = tastePicks;
  return talk === 0 ? (travel === 0 ? "장작" : "불쏘시개") : (travel === 0 ? "숯불" : "불티");
}

// 21일 뒤의 나: 내가 채운 칸(성향, 벽에서 누른 경험)과 두 사람이 채워 줄 칸을 함께 보여 줍니다
function renderDraft() {
  const did = document.querySelector(".wall figure.mine figcaption");
  const done = tastePicks.length === TASTE.length;
  const rows = [["성향", done ? tasteKind() : "", "세 번 고르면 적힙니다"], ["나만 해 본 일", did ? did.textContent : "", "위의 사진에서 하나를 누르면 적힙니다"],
    ["강점 두 개", "", "두 사람이 골라 줍니다"], ["두 사람이 본 한 순간", "", "옆 사람이 손으로 적어 줍니다"], ["기록 이름", "", "두 사람이 지어 줍니다"]];
  const filled = rows.filter(([, text]) => text).length;
  document.getElementById("draft").innerHTML = `<p class="draft-name">21일 뒤의 나</p>
    <dl>${rows.map(([name, text, wait]) => `<dt>${name}</dt><dd class="${text ? "in" : ""}">${text || wait}</dd>`).join("")}</dl>
    <p class="draft-note">${filled ? `다섯 칸 가운데 ${["", "한", "두"][filled]} 칸이 찼습니다` : "다섯 칸이 비어 있습니다"}</p>
    ${done ? `<a class="button" href="${escapeHtml(SITE.applyUrl)}">나머지 칸 채우러 가기</a>` : ""}`;
}

// 이름 예시: 첫 화면 종이 카드의 이름을 몇 초마다 바꾸고, '별일 아닌 일이 이름이 됩니다' 목록을 채웁니다
function setupNames() {
  const list = document.querySelector("[data-names]");
  list.innerHTML = EXAMPLE_NAMES.map(([from, name]) => `<li><p class="from">${escapeHtml(from)}</p><p class="to">${escapeHtml(name)}</p></li>`).join("");
  const card = document.querySelector(".namecard");
  const nameEl = card.querySelector("[data-name]");
  const fromEl = card.querySelector("[data-from]");
  let at = 0;
  const show = () => {
    const [from, name] = EXAMPLE_NAMES[at % EXAMPLE_NAMES.length];
    // 첫 화면 카드는 넓어서 정해 둔 줄바꿈 대신 자연스럽게 줄을 나눕니다
    nameEl.textContent = name.replace(/\n/g, " ");
    fromEl.textContent = from.replace(/\n/g, " ");
  };
  show();
  // 움직임을 줄이도록 설정한 사람에게는 첫 예시만 보여 줍니다
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  setInterval(() => {
    card.classList.add("swap");
    setTimeout(() => { at += 1; show(); card.classList.remove("swap"); }, 320);
  }, 3600);
}

// 친구에게 알려 주기: 휴대폰의 공유 창을 열고, 없으면 주소를 복사합니다
function setupShare() {
  document.querySelectorAll("[data-share]").forEach((button) => {
    const label = button.textContent;
    button.addEventListener("click", async () => {
      track("share_click");
      const url = location.origin + location.pathname;
      const data = { title: "모닥모닥, 21일의 도전", text: "처음 본 두 사람이 지어 준 내 이름을 인증서로 받는 21일. 광주에서 세 명이 한 팀이에요.", url };
      try {
        if (navigator.share) return await navigator.share(data);
        await navigator.clipboard.writeText(url);
        button.textContent = "주소를 복사했어요";
      } catch (error) {
        // 공유 창을 닫은 경우는 아무것도 하지 않습니다
        if (error.name === "AbortError") return;
        button.textContent = url;
      }
      setTimeout(() => (button.textContent = label), 2400);
    });
  });
}

// ---------- 방문자 세기 (구글 애널리틱스) ----------

// data.js 에 측정 ID 가 있으면 구글 애널리틱스를 불러옵니다. 이름이나 연락처는 보내지 않고, 방문과 누른 단추만 셉니다
function setupAnalytics() {
  if (!SITE.gaId) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  gtag("js", new Date());
  gtag("config", SITE.gaId);
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(SITE.gaId)}`;
  document.head.append(script);
}

// 한 가지 행동을 셉니다 (예: 신청하기를 누름). 측정 ID 가 없으면 아무것도 하지 않습니다
function track(name, params = {}) {
  if (window.gtag) gtag("event", name, { page: location.pathname, ...params });
}

// 모든 페이지 공통: 마감일, 비용, 모집 인원, 신청 단추, 인스타그램과 카카오톡 링크, 친구에게 알려 주기를 채웁니다
function renderPage() {
  setupAnalytics();
  document.querySelectorAll("[data-cost]").forEach((el) => (el.textContent = SITE.costText));
  document.querySelectorAll("[data-until]").forEach((el) => (el.textContent = formatDate(recruitUntil())));
  document.querySelectorAll("[data-round]").forEach((el) => (el.textContent = `${currentRound().no}기`));
  // 주소가 비어 있는 링크는 숨깁니다. 카카오톡은 링크가 들어 있는 줄(data-kakao-row)까지 함께 숨깁니다
  document.querySelectorAll("[data-instagram]").forEach((el) => (SITE.instagramUrl ? (el.href = SITE.instagramUrl) : (el.hidden = true)));
  document.querySelectorAll("[data-kakao]").forEach((el) => (SITE.kakaoUrl ? (el.href = SITE.kakaoUrl) : (el.hidden = true)));
  if (!SITE.kakaoUrl) document.querySelectorAll("[data-kakao-row]").forEach((el) => (el.hidden = true));
  document.querySelectorAll("[data-apply]").forEach((button) => {
    if (SITE.applyUrl) {
      button.href = SITE.applyUrl;
    } else {
      // 신청 링크가 아직 없으면 눌리지 않게 하고 안내 문구를 보여 줍니다
      button.removeAttribute("href");
      button.classList.add("disabled");
      button.textContent = "신청 준비 중";
    }
  });
  rememberSource();
  setupApplyForm();
  setupShare();
  // 신청하기와 카카오톡 문의를 누른 수를 셉니다. 어느 단추였는지(첫 화면, 아래 조작창 등)도 함께 적습니다
  document.querySelectorAll("[data-apply]").forEach((el) => el.addEventListener("click", () => track("apply_click", { where: el.closest(".dock") ? "dock" : el.closest("section")?.id || "page" })));
  document.querySelectorAll("[data-kakao]").forEach((el) => el.addEventListener("click", () => track("kakao_click")));
}

// 처음 들어온 주소에 경로 꼬리표(utm_source)가 있으면 기억해 둡니다. 신청서와 함께 보내 어느 경로에서 왔는지 압니다
function rememberSource() {
  const params = new URLSearchParams(location.search);
  if (!params.get("utm_source")) return;
  try {
    sessionStorage.setItem("modak:source", [params.get("utm_source"), params.get("utm_medium"), params.get("utm_campaign")].filter(Boolean).join("/"));
  } catch (error) {
    // 기억하지 못해도 신청에는 지장이 없습니다
  }
}

// 사이트 안 신청서: 빈칸을 확인하고, 구글 저장 프로그램으로 보낸 뒤 받았다는 안내를 보여 줍니다
function setupApplyForm() {
  const form = document.querySelector("[data-apply-form]");
  if (!form) return;
  const error = form.querySelector(".form-error");
  const button = form.querySelector('button[type="submit"]');
  // 빠진 칸을 알려 주고, 어느 칸에서 막혔는지 셉니다. 많이 막히는 칸은 문구를 고치거나 빼는 근거가 됩니다
  const showError = (text, field) => {
    error.textContent = text;
    error.hidden = false;
    track("apply_form_error", { field: field ? field.name : "send" });
    if (field) field.focus();
  };
  // 신청서를 처음 건드린 순간을 한 번만 셉니다. '신청서를 연 사람 → 쓰기 시작한 사람 → 보낸 사람' 중 어디서 빠지는지 봅니다
  let started = false;
  const start = () => { if (!started) { started = true; track("apply_form_start"); } };
  form.addEventListener("input", start);
  form.addEventListener("change", start);
  // 홍보 주소의 꼬리표로 들어왔으면 '어디서 알게 되셨나요'를 미리 골라 둡니다. 신청자가 바꿀 수 있습니다
  const SOURCE_NAMES = { "instagram/paid": "인스타그램 광고", instagram: "인스타그램 게시물", threads: "스레드", campus: "학교 커뮤니티",
    navercafe: "네이버 카페", openchat: "오픈채팅", naverblog: "블로그나 검색", poster: "포스터" };
  try {
    const [from, medium] = (sessionStorage.getItem("modak:source") || "").split("/");
    const name = SOURCE_NAMES[`${from}/${medium}`] || SOURCE_NAMES[from];
    if (name && !form.elements.source.value) form.elements.source.value = name;
  } catch (error) {
    // 기억이 없으면 신청자가 직접 고릅니다
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;
    const data = new FormData(form);
    const text = (name) => String(data.get(name) || "").trim();
    // 빠진 칸을 위에서부터 하나씩 알려 줍니다
    if (!text("name")) return showError("이름이나 불리고 싶은 이름을 적어 주세요.", form.elements.name);
    if (!text("contact")) return showError("연락받을 휴대폰 번호나 카카오톡 아이디를 적어 주세요.", form.elements.contact);
    if (!text("age")) return showError("나이대를 골라 주세요.", form.querySelector('[name="age"]'));
    if (!data.getAll("times").length) return showError("모일 수 있는 시간대를 하나 이상 골라 주세요.", form.querySelector('[name="times"]'));
    if (!text("area")) return showError("사는 동네를 적어 주세요.", form.elements.area);
    if (!text("source")) return showError("어디서 알게 되셨는지 골라 주세요.", form.elements.source);
    const unchecked = [...form.querySelectorAll('[name="ok"]')].find((box) => !box.checked);
    if (unchecked) return showError("‘확인해 주세요’의 네 칸에 모두 체크해 주세요.", unchecked);
    // 화면에 안 보이는 칸이 채워져 있으면 프로그램이 보낸 것이므로, 받은 것처럼 보이고 보내지 않습니다
    if (text("website")) return finish();

    let source = "";
    try { source = sessionStorage.getItem("modak:source") || ""; } catch (error) { /* 기억이 없으면 비워 둡니다 */ }
    button.disabled = true;
    button.textContent = "보내는 중…";
    try {
      await callBackend("apply", {
        apply: {
          round: currentRound().no, name: text("name"), contact: text("contact"), age: text("age"),
          times: data.getAll("times").join(", "), area: text("area"), source: text("source"), link: source, note: text("note"),
        },
      });
      track("apply_submit", { source: text("source") });
      finish();
    } catch (failure) {
      showError(`${failure.message} 계속 안 되면 인스타그램 메시지로 알려 주세요.`);
      button.disabled = false;
      button.textContent = "신청서 보내기";
    }
  });
  // 받았다는 안내로 바꾸고, 적은 연락처를 보여 줍니다
  function finish() {
    const done = form.nextElementSibling;
    done.querySelector("[data-done-contact]").textContent = String(new FormData(form).get("contact") || "").trim();
    form.hidden = true;
    done.hidden = false;
    done.focus();
  }
}

// 홈(첫 화면): 공통 내용에 더해 사진 누르기, 맛보기, 이름 예시, 영상 단추를 준비합니다
function renderHome() {
  renderPage();
  setupWall();
  setupTaste();
  setupNames();
  // 반복되는 영상을 멈추고 다시 트는 단추입니다. 움직임을 줄이도록 설정한 사람에게는 멈춘 채로 보여 줍니다
  const videos = document.querySelectorAll("video");
  const motion = document.getElementById("motion");
  const play = (on) => {
    videos.forEach((video) => { video.autoplay = on; if (on) video.play().catch(() => {}); else video.pause(); });
    motion.setAttribute("aria-label", on ? "영상 멈추기" : "영상 재생");
    motion.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${on ? "M3 2h3.5v12H3zM9.5 2H13v12H9.5z" : "M4 2l10 6-10 6z"}"/></svg>`;
    motion.onclick = () => play(!on);
  };
  play(!matchMedia("(prefers-reduced-motion: reduce)").matches);
  motion.hidden = false;
}

// ---------- 저장 ----------

// 구글 저장 프로그램에 연결되어 있는지 알려 줍니다 (주소가 비어 있으면 시험 모드)
function hasBackend() {
  return Boolean(SITE.backendUrl);
}

// 구글 저장 프로그램에 요청을 보내고 답을 받습니다. 실패하면 오류를 냅니다
// 첫날처럼 여러 팀이 한꺼번에 누르면 구글이 잠시 받지 못할 수 있습니다. 그럴 때는 몇 초 쉬었다가 세 번까지 다시 보냅니다
async function callBackend(action, payload) {
  for (let left = 3; ; left -= 1) {
    try {
      return await sendOnce(action, payload);
    } catch (error) {
      if (!error.retry || !left) throw error;
      // 모두 같은 때에 다시 보내지 않도록 쉬는 시간을 저마다 다르게 합니다
      await new Promise((resolve) => setTimeout(resolve, 1500 + Math.random() * 3000));
    }
  }
}

// 요청을 한 번 보냅니다. 다시 보내면 될 만한 실패에는 retry 표시를 붙입니다
async function sendOnce(action, payload) {
  const response = await fetch(SITE.backendUrl, {
    method: "POST",
    // 브라우저가 사전 확인 요청을 보내지 않도록 단순한 글자 형식으로 보냅니다
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action, ...payload }),
  });
  // 구글이 답 대신 오류 쪽을 보내면 읽을 수 없으므로, 알아들을 수 있는 안내로 바꿉니다
  const result = await response.json().catch(() => ({ retry: true, message: "저장 프로그램이 응답하지 않습니다. 잠시 뒤 다시 눌러 주세요." }));
  if (!result.ok) throw Object.assign(new Error(result.message || "요청을 처리하지 못했습니다."), { retry: Boolean(result.retry) });
  return result;
}

// 이 휴대폰에 내용을 보관할 때 쓰는 이름을 만듭니다 (팀과 사람마다 따로)
function cacheKey(teamCode, personKey) {
  return `modak21:${teamCode}:${personKey}`;
}

// 이 휴대폰에 보관해 둔 내용을 읽습니다. 없거나 읽을 수 없으면 null 을 돌려줍니다
function loadCache(teamCode, personKey) {
  try {
    return JSON.parse(localStorage.getItem(cacheKey(teamCode, personKey)));
  } catch (error) {
    return null;
  }
}

// 지금 참가자의 내용을 이 휴대폰에 보관합니다. 저장이 막힌 브라우저에서도 멈추지 않게 합니다
function saveCache() {
  try {
    const { team, personKey, name, approved, answers, done, play } = current;
    localStorage.setItem(cacheKey(team.code, personKey), JSON.stringify({ team, name, approved, answers, done, play }));
    localStorage.setItem("modak21:last", JSON.stringify({ team: team.code, key: personKey }));
  } catch (error) {
    // 보관하지 못해도 화면은 계속 쓸 수 있습니다
  }
}

// 한 회차를 마칩니다. 구글에 연결되어 있으면 남긴 카드를 보내고, 성공했을 때만 완료로 표시합니다
async function completeSession(number) {
  const answers = current.answers[number] || {};
  if (hasBackend()) {
    const labels = Object.fromEntries(Object.keys(answers).map((key) => [key, LABELS[key] || key]));
    await callBackend("complete", { team: current.team.code, pin: current.personKey, session: number, answers, labels });
  }
  if (!current.done[number]) current.done[number] = { at: todayKST() };
  saveCache();
}

// ---------- 들어오기 ----------

// 팀 코드와 개인 코드(시험 모드에서는 이름)로 들어옵니다. 성공하면 current 를 채웁니다
async function enterTeam(teamCode, second) {
  const code = String(teamCode || "").trim().toUpperCase();
  const value = String(second || "").trim();
  const saved = loadCache(code, value) || {};
  if (hasBackend()) {
    // 구글 시트의 '참가자' 탭에 등록된 코드인지 확인하고, 저장된 내용을 받아 옵니다
    let result;
    try {
      result = await callBackend("login", { team: code, pin: value });
    } catch (error) {
      // 인터넷이 끊겼어도 이 휴대폰에 남은 내용이 있으면 그것으로 엽니다. 마치기를 누를 때 다시 연결합니다
      if (!(error instanceof TypeError) || !saved.team) throw error;
      current = { ...saved, personKey: value };
      return;
    }
    // 아직 마치지 않은 회차에서 고른 것은 이 휴대폰에만 있으므로, 받은 내용과 합칩니다
    const answers = { ...(saved.answers || {}), ...(result.answers || {}) };
    current = { team: { code, name: result.teamName, start: result.start }, personKey: value, name: result.name,
      answers, done: result.done || {}, approved: Boolean(result.approved), play: saved.play || {} };
  } else {
    const team = TEAMS.find((item) => item.code.toUpperCase() === code);
    if (!team) throw new Error("팀 코드를 찾을 수 없습니다. 운영진에게 받은 코드를 다시 확인해 주세요.");
    if (!value) throw new Error("이름을 적어 주세요.");
    current = { team, personKey: value, name: value, answers: saved.answers || {}, done: saved.done || {}, approved: true, play: saved.play || {} };
  }
  saveCache();
}

// 들어온 상태를 지우고 코드 입력 화면으로 돌아갑니다
function leaveTeam() {
  try {
    localStorage.removeItem("modak21:last");
  } catch (error) {
    // 지울 것이 없으면 그대로 진행합니다
  }
  current = null;
  document.querySelector("#team-view").hidden = true;
  document.querySelector("#team-enter").hidden = false;
}

// ---------- 여섯 번의 목록 ----------

// 회차의 상태를 알려 줍니다: "done"(마침), "open"(할 수 있음), "locked"(아직 못 함)
function sessionStatus(number) {
  if (current.done[number]) return "done";
  if (!current.team.start || todayKST() < current.team.start) return "locked";
  return number === 1 || current.done[number - 1] ? "open" : "locked";
}

// 팀 이름 아래에 보이는 기간 안내를 만듭니다
function periodText() {
  const { start } = current.team;
  if (!start) return "시작일을 정하고 있습니다";
  const last = addDays(start, SITE.periodDays - 1);
  const today = todayKST();
  if (today < start) return `<span class="nowrap">${formatDate(start)}</span>에 시작합니다`;
  if (current.done[SESSIONS.length]) return "여섯 번을 모두 마쳤습니다";
  const day = daysBetween(start, today) + 1;
  if (day <= SITE.periodDays) return `21일 중 ${day}일째 · <span class="nowrap">${formatDate(last)}</span>까지`;
  const extended = addDays(last, SITE.extendDays);
  return today <= extended ? `7일 연장권을 쓰면 <span class="nowrap">${formatDate(extended)}</span>까지` : "기간이 지났습니다. 불지기가 운영진에게 알려 주세요";
}

// 팀의 첫 화면을 그립니다: 여섯 칸의 카드 모음. 마친 회차에는 얻은 카드가 보입니다
function renderDashboard() {
  const cells = SESSIONS.map((session, index) => {
    const number = index + 1;
    const status = sessionStatus(number);
    const answers = current.answers[number] || {};
    const got = session.cards.map((key) => answers[key]).filter(Boolean);
    const started = (current.play[number] || {}).at > 0;
    const note = status === "done" ? got.map(escapeHtml).join("<br>") || session.card
      : status === "open" ? (started ? "이어서 하기" : "시작하기")
      : number === 1 ? "팀 시작일에 열립니다" : `${number - 1}회를 마치면 열립니다`;
    const tag = status === "locked" ? "div" : "button";
    return `<${tag} class="slot ${status}" ${status === "locked" ? "" : `type="button" data-open="${number}"`}>
      <img src="images/s${number}.webp" alt="" width="1000" height="1000">
      <span class="slot-text"><span class="slot-no">${number}회</span><span class="slot-name">${session.name}</span><span class="slot-note">${note}</span></span></${tag}>`;
  }).join("");

  let certificate = "";
  if (current.done[SESSIONS.length]) {
    certificate = current.approved ? `<button type="button" class="button" id="open-certificate">기록 인증서 보기</button>`
      : `<p class="notice">운영진이 기록을 확인하면 인증서가 열립니다.</p>`;
  }

  document.body.classList.remove("playing");
  const view = document.querySelector("#team-view");
  view.innerHTML = `<div class="team-head"><div><h1>${escapeHtml(current.team.name)}</h1><p>${escapeHtml(current.name)} 님 · ${periodText()}</p></div>${certificate}</div>
    <div class="slots">${cells}</div>
    ${hasBackend() ? "" : `<p class="notice">시험 모드입니다. 남긴 내용은 이 휴대폰에만 저장됩니다.</p>`}
    <button type="button" class="text-button" id="team-leave">다른 코드로 들어가기</button>`;
  view.querySelectorAll("[data-open]").forEach((cell) => cell.addEventListener("click", () => startPlay(Number(cell.dataset.open))));
  view.querySelector("#team-leave").addEventListener("click", leaveTeam);
  const open = view.querySelector("#open-certificate");
  if (open) open.addEventListener("click", renderCertificate);
  window.scrollTo(0, 0);
}

// ---------- 팀 화면 시작 ----------

// 코드로 들어와 여섯 칸의 목록을 보여 줍니다
async function openTeam(code, second) {
  await enterTeam(code, second);
  document.querySelector("#team-enter").hidden = true;
  document.querySelector("#team-view").hidden = false;
  renderDashboard();
}

// 들어가기 버튼을 눌렀을 때: 성공하면 팀 화면을, 실패하면 안내 문구를 보여 줍니다
async function onEnterSubmit(event) {
  event.preventDefault();
  const message = document.querySelector("#team-error");
  const button = document.querySelector("#team-form button");
  message.textContent = "";
  button.disabled = true;
  button.textContent = "여는 중…";
  try {
    await openTeam(document.querySelector("#team-code").value, document.querySelector("#team-second").value);
  } catch (error) {
    message.textContent = error instanceof TypeError ? "인터넷 연결을 확인하고 다시 눌러 주세요." : error.message;
  }
  button.disabled = false;
  button.textContent = "들어가기";
}

// 팀 화면 시작: 주소의 팀 코드를 채우고, 지난번에 들어온 기록이 있으면 바로 들어갑니다
async function renderTeamPage() {
  if (!hasBackend()) document.querySelector("#second-label").textContent = "이름 (시험 모드)";
  document.querySelector("#team-form").addEventListener("submit", onEnterSubmit);
  const fromAddress = new URLSearchParams(location.search).get("team");
  if (fromAddress) document.querySelector("#team-code").value = fromAddress;
  let last = null;
  try {
    last = JSON.parse(localStorage.getItem("modak21:last"));
  } catch (error) {
    last = null;
  }
  if (last && (!fromAddress || fromAddress.toUpperCase() === last.team)) {
    // 기다리는 동안 빈 입력칸 대신 여는 중이라고 알려 줍니다
    const form = document.querySelector("#team-form");
    const loading = document.querySelector("#team-loading");
    form.hidden = true;
    loading.hidden = false;
    try {
      await openTeam(last.team, last.key);
    } catch (error) {
      // 자동으로 들어가지 못하면 지난번 코드를 채워 두어 단추만 다시 누르면 되게 합니다
      document.querySelector("#team-code").value = last.team;
      document.querySelector("#team-second").value = last.key;
      document.querySelector("#team-error").textContent = error instanceof TypeError ? "인터넷 연결을 확인하고 들어가기를 눌러 주세요." : error.message;
    }
    form.hidden = false;
    loading.hidden = true;
  }
}
