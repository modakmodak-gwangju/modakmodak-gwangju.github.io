// ============================================================
// 회차를 진행하는 화면입니다. data.js 의 screens 를 한 장씩 넘기며 보여 줍니다.
// 세 사람의 휴대폰은 서로 연결되어 있지 않습니다. 대신 팀 코드로 순서를 섞기 때문에
// 세 화면에 같은 카드가 같은 순서로 나오고, 자리 번호에 따라 다른 내용(숫자, 단서)이 나옵니다.
// ============================================================

// 지금 진행 중인 회차 번호와 타이머
let playing = 0;
// 한 팀의 인원. 자리 번호와 읽는 순서, 서로 다른 내용을 나누는 게임이 이 수를 따릅니다
const TEAM_SIZE = 3;
let timerId = null;
// 카드를 넘기는 게임에서 아래 큰 단추가 할 일 { label, go }. 비어 있으면 다음 화면으로 넘어갑니다
let turn = null;
// 게임을 다 하지 않고 넘어가려 할 때 한 번 물어봤는지
let asked = false;

// ---------- 섞기 ----------

// 글자(씨앗)로 늘 같은 순서의 무작위 수를 만들어 줍니다
function seededRandom(seedText) {
  let seed = 2166136261;
  for (const ch of seedText) seed = Math.imul(seed ^ ch.codePointAt(0), 16777619) >>> 0;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 목록을 팀마다 다르게, 같은 팀에서는 똑같이 섞습니다
function shuffleForTeam(list, name) {
  const random = seededRandom(`${current.team.code}:${name}`);
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// 숫자 줄 세우기: 서로 15 넘게 떨어진 숫자 세 개를 뽑아 자리 순서대로 돌려줍니다
function lineupNumbers(round) {
  const random = seededRandom(`${current.team.code}:number:${round}`);
  for (;;) {
    const numbers = Array.from({ length: 3 }, () => 1 + Math.floor(random() * 100));
    const sorted = [...numbers].sort((a, b) => a - b);
    if (sorted.every((value, i) => i === 0 || value - sorted[i - 1] >= 15)) return numbers;
  }
}

// ---------- 진행 상태 ----------

// 이 회차의 진행 상태: at(화면 번호), seat(자리), solo(마친 회차를 고치는 중인지), 게임별 값
function state() {
  if (!current.play[playing]) current.play[playing] = { at: 0, seat: 0 };
  return current.play[playing];
}

// 내 자리 번호. 아직 고르지 않았으면 1번으로 봅니다
function mySeat() {
  return state().seat || 1;
}

// 이 회차에서 남긴 카드를 읽고 씁니다
function answersNow() {
  if (!current.answers[playing]) current.answers[playing] = {};
  return current.answers[playing];
}

// 회차를 엽니다. 이미 마친 회차는 카드를 고치는 화면부터 보여 줍니다
function startPlay(number) {
  playing = number;
  if (current.done[number]) startSolo();
  document.body.classList.add("playing");
  keepAwake();
  showScreen();
}

// 모임 중에 휴대폰 화면이 저절로 꺼지지 않게 합니다. 지원하지 않는 휴대폰에서는 그냥 지나갑니다
let wakeLock = null;
async function keepAwake() {
  try {
    wakeLock = await navigator.wakeLock.request("screen");
  } catch (error) {
    wakeLock = null;
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && document.body.classList.contains("playing")) keepAwake();
});

// 지금 지나가는 화면의 번호들. 마친 회차를 고칠 때는 카드를 정하는 화면만 지납니다
function route() {
  const all = SESSIONS[playing - 1].screens.map((screen, i) => i);
  if (!state().solo) return all;
  return all.filter((i) => {
    const { solo, w } = SESSIONS[playing - 1].screens[i];
    return solo || ["pairs", "kind", "challenge", "finish"].includes(w);
  });
}

// 마친 회차의 카드 고치기를 시작합니다
function startSolo() {
  state().solo = true;
  state().at = route()[0];
}

// 진행을 멈추고 목록으로 돌아갑니다. 위치는 저장되어 있어 이어서 할 수 있습니다
function leavePlay() {
  clearInterval(timerId);
  if (wakeLock) wakeLock.release().catch(() => {});
  saveCache();
  renderDashboard();
}

// 앞이나 뒤로 화면을 옮깁니다
function move(step) {
  const now = state();
  const list = route();
  const to = list[list.indexOf(now.at) + step];
  if (to === undefined) return;
  now.at = to;
  saveCache();
  showScreen();
}

// ---------- 화면 그리기 ----------

// 소리 내어 읽는 글을 문장마다 한 줄로 나눕니다. 읽는 사람이 쉴 곳과, 듣는 사람이 할 일을 찾기 쉽습니다
function sayLines(text) {
  return `<div class="say">${text.replace(/([.?]) /g, "$1\n").split("\n").map((line) => `<p>${line}</p>`).join("")}</div>`;
}

// 기록장을 언제 펴는지 알려 주는 줄입니다. 적을 것이 없는 화면에는 아무것도 나오지 않습니다
function bookLine(screen) {
  if (state().solo) return "";
  if (screen.pen) return `<p class="book pen"><b>펜을 드는 시간</b>기록장 ${screen.pen}쪽</p>`;
  return screen.open ? `<p class="book"><b>펴서 읽기만</b>기록장 ${screen.open}쪽</p>` : "";
}

// 말이 막힐 때 누르는 단추입니다. 누를 때마다 물어볼 말이 하나씩 바뀝니다
function showAsk(box, list) {
  const from = current.team.code.length + playing; // 팀과 회차마다 다른 질문부터 나오게 합니다
  let at = 0;
  const button = box.querySelector("button");
  button.addEventListener("click", () => {
    box.querySelector("p").textContent = list[(from + at) % list.length];
    button.textContent = "다른 질문";
    at += 1;
  });
}

// 휴대폰 한 대를 가운데 놓고 함께 보는 화면에서, 이 휴대폰이 가운데 놓일 것인지 알려 줍니다
// 보통은 1번 자리입니다. 텔레파시 재도전만은 지난번 점수가 남아 있는 휴대폰으로 합니다
function isCenter(screen) {
  if ((state().center || {})[state().at]) return true;
  if (screen.list === "again") return Boolean((current.answers[3] || {}).tele);
  return mySeat() === 1;
}

// 가운데 놓지 않는 휴대폰에는 쉬어도 된다는 안내만 보여 줍니다
function showRest(box, screen) {
  const whose = screen.list === "again" ? "세 번째 날의 점수가 남아 있는 휴대폰을" : "1번 자리 휴대폰을";
  draw(box, `<div class="card table"><p class="big">${whose} 함께 봅니다</p><p>내 휴대폰은 잠시 내려놓으세요. 게임이 끝나면 ‘다음’을 누릅니다.</p></div>
    <button type="button" class="text-button" data-do="here">이 휴대폰을 가운데에 놓기</button>`, {
    here: () => { const now = state(); now.center = { ...now.center, [now.at]: true }; saveCache(); showScreen(); },
  });
}

// 지금 화면 한 장을 그립니다: 위쪽 진행 막대, 가운데 내용, 아래쪽 단추
function showScreen() {
  clearInterval(timerId);
  turn = null;
  asked = false;
  const session = SESSIONS[playing - 1];
  const now = state();
  const screen = session.screens[now.at];
  const reader = (now.at % TEAM_SIZE) + 1;
  const isLast = now.at === session.screens.length - 1;
  const list = route();
  const step = list.indexOf(now.at) + 1;
  const mode = now.solo ? " · 고치기" : "";
  let readerLine = "";
  // 소리 내어 읽는 글이 있고 혼자 고르는 화면이 아니면, 읽을 사람을 알려 줍니다
  if (screen.say && now.seat && !screen.solo && !now.solo) {
    readerLine = reader === now.seat ? `<p class="reader mine">이번 화면은 내가 읽습니다</p>` : `<p class="reader">${reader}번 자리가 읽어 주세요</p>`;
  }
  // 세 대가 한꺼번에 울리지 않게, 시간은 1번 자리(함께 보는 화면에서는 가운데 놓인 휴대폰)만 잽니다
  const timed = screen.min && !now.solo && (screen.shared ? isCenter(screen) : mySeat() === 1);
  const view = document.querySelector("#team-view");
  view.innerHTML = `
    <div class="play">
      <div class="play-top"><button type="button" class="text-button" id="leave">목록</button><span>${playing}회 ${session.name}${mode}</span><span class="count">${step} / ${list.length}</span></div>
      <div class="bar"><span style="transform:scaleX(${step / list.length})"></span></div>
      <div class="play-body">
        ${readerLine}
        <h1 tabindex="-1">${screen.t}</h1>
        ${screen.say ? sayLines(screen.say) : ""}
        ${screen.note && !now.solo ? `<p class="hint">${screen.note}</p>` : ""}
        ${screen.img ? `<img class="help" src="images/${screen.img}.webp" alt="" width="1000" height="667">` : ""}
        <div id="game"></div>
        ${screen.ask && !now.solo ? `<div class="ask"><button type="button" class="text-button">말이 막히면</button><p aria-live="polite"></p></div>` : ""}
        ${bookLine(screen)}
      </div>
      <div class="play-bottom">
        <p class="error" id="play-error" role="alert"></p>
        <button type="button" class="button quiet" id="prev" ${step === 1 ? "disabled" : ""}>이전</button>
        ${timed ? `<button type="button" class="button quiet timer" id="timer">${screen.min}분 재기</button>` : ""}
        <button type="button" class="button" id="next">${isLast ? "이 회차 마치기" : "다음"}</button>
      </div>
    </div>`;
  view.querySelector("#leave").addEventListener("click", leavePlay);
  view.querySelector("#prev").addEventListener("click", () => move(-1));
  view.querySelector("#next").addEventListener("click", () => (turn ? turn.go() : isLast ? onFinish() : onNext(screen)));
  if (timed) view.querySelector("#timer").addEventListener("click", (event) => toggleTimer(event.currentTarget, screen.min));
  if (screen.ask && !now.solo) showAsk(view.querySelector(".ask"), screen.ask);
  if (screen.shared && !isCenter(screen)) showRest(view.querySelector("#game"), screen);
  else if (screen.w) GAMES[screen.w](view.querySelector("#game"), screen);
  window.scrollTo(0, 0);
  view.querySelector("h1").focus({ preventScroll: true });
}

const STOP = "여기까지 하기";

// 아래 큰 단추가 할 일을 정합니다. 카드가 남은 동안에는 카드를 넘기고, 다 넘기면 다음 화면으로 갑니다
function setTurn(label, go) {
  turn = go ? { label, go } : null;
  const next = document.querySelector("#next");
  next.textContent = label || "다음";
  next.classList.toggle("quiet", label === STOP); // 게임을 그만두는 단추는 눈에 덜 띄게 합니다
}

// 다음으로 넘어가기 전에, 꼭 정해야 하는 것이 있으면 안내합니다
function onNext(screen) {
  const answers = answersNow();
  const message = document.querySelector("#play-error");
  // 경매나 텔레파시가 끝나지 않았으면 한 번 되묻고, 다시 누르면 넘어갑니다
  const unfinished = (screen.w === "auction" && auctionState().at < VALUES.length) || (screen.w === "telepathy" && isCenter(screen) && !answers[screen.save]);
  if (unfinished && !asked) {
    asked = true;
    message.textContent = "아직 카드가 남았습니다. 여기까지만 하려면 한 번 더 누르세요.";
    return;
  }
  if (screen.w === "seat" && !state().seat) message.textContent = "내 자리 번호를 눌러 주세요.";
  else if (screen.w === "write" && screen.need.some((key) => !answers[key])) message.textContent = "한 줄을 적어 주세요.";
  else if (screen.w === "choose" && screen.save.some((key) => !answers[key])) message.textContent = "두 개를 골라 주세요.";
  else if (screen.w === "kind" && !answers.kind) message.textContent = "카드를 하나 골라 주세요.";
  else if (screen.w === "self" && !answers.self) message.textContent = "하나를 골라 주세요. 나만 봅니다.";
  else if (screen.w === "challenge" && !answers.challenge) message.textContent = "다음 도전을 하나 골라 주세요.";
  else move(1);
}

// 회차 마치기: 빠진 카드가 있으면 그 화면으로 보내고, 없으면 저장하고 목록으로 돌아갑니다
async function onFinish() {
  const session = SESSIONS[playing - 1];
  const button = document.querySelector("#next");
  const message = document.querySelector("#play-error");
  const missing = session.cards.filter((key) => key !== "rare2").find((key) => !answersNow()[key]);
  if (missing) {
    message.textContent = `아직 고르지 않은 카드가 있습니다: ${LABELS[missing]}. ‘이전’을 눌러 골라 주세요.`;
    return;
  }
  button.disabled = true;
  button.textContent = "저장하는 중…";
  try {
    await completeSession(playing);
    Object.assign(state(), { at: 0, solo: false });
    // 마지막 회차를 마쳤고 운영진의 확인도 끝났으면 바로 인증서를 보여 줍니다
    if (playing === SESSIONS.length && current.approved) {
      clearInterval(timerId);
      saveCache();
      document.body.classList.remove("playing");
      renderCertificate();
    } else leavePlay();
  } catch (error) {
    message.textContent = "저장하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.";
    button.disabled = false;
    button.textContent = "이 회차 마치기";
  }
}

// 타이머: 누르면 남은 시간을 세고, 다시 누르면 처음으로 돌아갑니다. 끝나면 휴대폰이 떨립니다
function toggleTimer(button, minutes, done) {
  if (button.classList.contains("running")) {
    clearInterval(timerId);
    button.classList.remove("running");
    button.textContent = `${minutes}분 재기`;
    return;
  }
  const end = Date.now() + minutes * 60000;
  const tick = () => {
    const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    button.textContent = left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "시간이 다 됐어요";
    if (!left) {
      clearInterval(timerId);
      button.classList.remove("running");
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      if (done) done();
    }
  };
  clearInterval(timerId);
  button.classList.add("running");
  timerId = setInterval(tick, 250);
  tick();
}

// ---------- 게임에서 함께 쓰는 조각 ----------

// 상자 안에 내용을 그리고, data-do 가 붙은 단추를 누르면 정해 둔 일을 하게 합니다
function draw(box, html, actions = {}) {
  // 키보드로 누르던 단추를 기억했다가, 새로 그린 뒤 같은 단추로 돌아갑니다
  const focused = box.contains(document.activeElement) ? document.activeElement.dataset : null;
  box.innerHTML = html;
  asked = false;
  document.querySelector("#play-error").textContent = "";
  if (focused) {
    const same = [...box.querySelectorAll("[data-do]")].find((el) => el.dataset.do === focused.do && el.dataset.value === focused.value && !el.disabled);
    const target = same || box.querySelector(".big, .huge") || box;
    if (!same) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
  box.querySelectorAll("[data-do]").forEach((el) => el.addEventListener("click", () => actions[el.dataset.do](el.dataset.value, el)));
}

// 카드 아래의 작은 줄: 앞으로 돌아가기, 몇 번째인지, 여기까지만 하기
function deckNav(at, total, word) {
  return `<div class="deck-nav"><button type="button" class="text-button" data-do="back" ${at === 0 ? "disabled" : ""}>앞 ${word}</button><span>${at + 1} / ${total}</span>
    <button type="button" class="text-button" data-do="stop" ${at === total - 1 ? "disabled" : ""}>${STOP}</button></div>`;
}

// 카드 묶음을 한 장씩 넘기는 화면입니다. face 는 카드 한 장의 모양을 만드는 함수
function showDeck(box, key, cards, face, from = 0) {
  const now = state();
  const at = Math.min(now[key] || 0, cards.length - 1);
  const go = (step) => { now[key] = at + step; saveCache(); showDeck(box, key, cards, face, step); };
  box.setAttribute("aria-live", "polite");
  draw(box, `<div class="card table${from ? " deal" : ""}" style="--from:${from * 20}px">${face(cards[at], at)}</div>${deckNav(at, cards.length, "카드")}`, { back: () => go(-1), stop: () => move(1) });
  if (at < cards.length - 1) setTurn("다음 카드", () => go(1));
  else setTurn();
}

// 경매의 상태: 몇 번째 카드인지, 산 것(낱말: 값), 아깝게 놓친 것(낱말: 값)
function auctionState() {
  const now = state();
  if (!now.auction) now.auction = { at: 0, won: {}, lost: {}, log: [] };
  return now.auction;
}

// 경매에서 건 코인을 '자유:47:샀음|인정:30:놓침' 꼴로 답에 남깁니다. 마지막 날 '숨은 기록'이 다른 휴대폰에서도 읽을 수 있게 시트에 함께 저장됩니다
function recordBids() {
  const auction = auctionState();
  answersNow().bids = [...Object.entries(auction.won).map(([word, coin]) => `${word}:${coin}:샀음`), ...Object.entries(auction.lost).map(([word, coin]) => `${word}:${coin}:놓침`)].join("|");
}

// 경매에서 남은 코인을 셉니다
function coinsLeft() {
  return 100 - Object.values(auctionState().won).reduce((sum, coin) => sum + coin, 0);
}

// 성향 카드를 정합니다. 반반으로 갈린 사람에게는 고를 수 있는 카드를 여러 장 돌려줍니다
function kindChoices() {
  const answers = answersNow();
  const count = (rules) => rules.filter(([number, side]) => answers[`p${number}`] === side).length;
  const sides = (score, high, low) => (score >= 3 ? [high] : score <= 1 ? [low] : [high, low]);
  const outside = sides(count([[1, "오른쪽"], [9, "왼쪽"], [11, "왼쪽"], [12, "왼쪽"]]), "바깥", "안");
  const plan = sides(count([[2, "왼쪽"], [4, "왼쪽"], [5, "왼쪽"], [8, "왼쪽"]]), "계획", "즉흥");
  const names = { "바깥즉흥": "불쏘시개", "바깥계획": "장작", "안계획": "숯불", "안즉흥": "불티" };
  return outside.flatMap((a) => plan.map((b) => names[a + b]));
}

// 이 팀에 나오는 경험 카드 열다섯 장: 보통 카드 열한 장에 거꾸로 카드 네 장을 섞습니다. [글, 거꾸로인지]
function experienceCards() {
  return shuffleForTeam([...shuffleForTeam(EXPERIENCES, "exp").slice(0, 11).map((text) => [text, false]), ...shuffleForTeam(REVERSE, "rev").slice(0, 4).map((text) => [text, true])], "expmix");
}

// 지금까지 모은 카드를 종류별로 돌려줍니다: [이름, 카드 글들]. 놓쳐서 아쉬운 가치로 바꿨으면 그것을 씁니다
function myCards() {
  const item = (number, key) => (current.answers[number] || {})[key] || "";
  const groups = { record: ["기록 이름", item(5, "record")], kind: ["성향", item(1, "kind")], rare: ["나만 해 본 일", item(2, "rare1"), item(2, "rare2")],
    title: ["강점", item(3, "title1"), item(3, "title2")], value: ["가치", item(4, "value1"), item(6, "missed") || item(4, "value2")] };
  return Object.fromEntries(Object.entries(groups).map(([key, [name, ...cards]]) => [key, [name, cards.filter(Boolean)]]));
}

// ---------- 게임 ----------

const GAMES = {
  // 자리 번호를 누릅니다
  seat(box) {
    const now = state();
    const seats = Array.from({ length: TEAM_SIZE }, (_, i) => `<button type="button" class="seat ${now.seat === i + 1 ? "on" : ""}" data-do="sit" data-value="${i + 1}" aria-pressed="${now.seat === i + 1}">${i + 1}</button>`).join("");
    draw(box, `<div class="seats">${seats}</div>`, { sit: (value) => { now.seat = Number(value); saveCache(); GAMES.seat(box); } });
  },

  // 둘 중 하나: 고른 뒤 아래 단추로 다음 문제로 넘어갑니다
  pairs(box) {
    const answers = answersNow();
    const now = state();
    const at = Math.min(now.pair || 0, PAIRS.length - 1);
    const picked = answers[`p${at + 1}`];
    const go = (step) => { now.pair = Math.min(PAIRS.length - 1, Math.max(0, at + step)); saveCache(); GAMES.pairs(box); };
    const all = PAIRS.every((_, i) => answers[`p${i + 1}`]);
    draw(box, `<div class="versus">
        <button type="button" class="${picked === "왼쪽" ? "on" : ""}" aria-pressed="${picked === "왼쪽"}" data-do="pick" data-value="왼쪽">${PAIRS[at][0]}</button>
        <button type="button" class="${picked === "오른쪽" ? "on" : ""}" aria-pressed="${picked === "오른쪽"}" data-do="pick" data-value="오른쪽">${PAIRS[at][1]}</button></div>
      <div class="deck-nav"><button type="button" class="text-button" data-do="back" ${at === 0 ? "disabled" : ""}>앞 문제</button><span>${at + 1} / ${PAIRS.length}</span></div>
      <p class="hint center">${all && at === PAIRS.length - 1 ? "열두 문제를 모두 골랐습니다. 아래의 ‘다음’을 누르세요." : picked ? "하나, 둘, 셋에 함께 보여 주세요" : "나와 더 가까운 쪽을 누르세요"}</p>`, {
      pick: (value) => { answers[`p${at + 1}`] = value; saveCache(); GAMES.pairs(box); },
      back: () => go(-1),
    });
    // 성향 카드는 열두 문제의 답으로 정해지므로, 고르지 않으면 넘어가지 않습니다
    if (at < PAIRS.length - 1) setTurn("다음 문제", () => (picked ? go(1) : (document.querySelector("#play-error").textContent = "하나를 골라 주세요.")));
    else setTurn();
  },

  // MBTI 를 모르는 사람에게 질문 네 개로 오늘의 네 글자를 정해 줍니다. 저장하지 않습니다
  mbti(box) {
    const questions = [["오늘 모임이 끝나면", "기운이 난다", "집에 가서 쉬어야 한다", "EI"], ["처음 가는 식당에서", "메뉴판의 사진과 가격을 본다", "가게의 분위기와 느낌을 본다", "SN"],
      ["친구가 고민을 말하면", "방법부터 떠오른다", "마음부터 쓰인다", "TF"], ["여행 전날 가방은", "미리 싸 둔다", "아침에 싼다", "JP"]];
    let letters = "";
    const ask = () => {
      if (letters.length === 4) return draw(box, `<div class="card"><p class="card-note">오늘의 네 글자. 나만 보세요</p><p class="huge">${letters}</p></div>`);
      const [q, a, b, pair] = questions[letters.length];
      return draw(box, `<p class="question">${q}</p><div class="versus"><button type="button" data-do="pick" data-value="${pair[0]}">${a}</button><button type="button" data-do="pick" data-value="${pair[1]}">${b}</button></div>`,
        { pick: (letter) => { letters += letter; ask(); } });
    };
    draw(box, `<button type="button" class="button quiet" data-do="start">오늘의 네 글자 정하기</button>`, { start: ask });
  },

  // MBTI 맞히기: 주인공의 네 글자를 고르고 크게 보여 줍니다. 저장하지 않습니다
  guess(box) {
    const pairs = [["E", "사람들 속에서 힘을 얻는다", "I", "혼자 있을 때 얻는다"], ["S", "눈앞의 사실을 본다", "N", "가능성을 본다"],
      ["T", "따져 보고 정한다", "F", "마음을 살피고 정한다"], ["J", "정해 두는 편", "P", "열어 두는 편"]];
    const picked = ["", "", "", ""];
    const ask = () => draw(box, `<p class="hint">내가 주인공일 때는 기다려 주세요.</p>
      ${pairs.map(([a, aText, b, bText], i) => `<div class="letters">${[[a, aText], [b, bText]].map(([letter, text]) => `<button type="button" class="${picked[i] === letter ? "on" : ""}" aria-pressed="${picked[i] === letter}" data-do="pick" data-value="${i}${letter}"><b>${letter}</b><span>${text}</span></button>`).join("")}</div>`).join("")}
      <button type="button" class="button wide" data-do="open" ${picked.every(Boolean) ? "" : "disabled"}>크게 보여 주기</button>`, {
      pick: (value) => { picked[Number(value[0])] = value[1]; ask(); },
      open: () => draw(box, `<div class="card flip"><p class="card-note">내가 본 주인공은</p><p class="huge">${picked.join("")}</p></div><button type="button" class="button quiet" data-do="again">다음 주인공</button>`,
        { again: () => { picked.fill(""); ask(); } }),
    });
    ask();
  },

  // 성향 카드: 고른 답으로 정해진 카드를 보여 줍니다. 반반이면 본인이 고릅니다
  kind(box) {
    const answers = answersNow();
    if (!PAIRS.every((_, i) => answers[`p${i + 1}`])) {
      draw(box, `<p class="hint">‘둘 중 하나’를 모두 골라야 카드가 나옵니다.</p><button type="button" class="button quiet" data-do="go">고르러 가기</button>`,
        { go: () => { state().at = SESSIONS[0].screens.findIndex((screen) => screen.w === "pairs"); saveCache(); showScreen(); } });
      return;
    }
    const choices = kindChoices();
    if (!choices.includes(answers.kind)) answers.kind = choices.length === 1 ? choices[0] : "";
    saveCache();
    draw(box, `${choices.length > 1 ? `<p class="hint">고른 답이 반반입니다. 나에게 더 가까운 카드를 고르세요.</p>` : `<p class="hint">오늘 고른 답으로 본 나입니다.</p>`}
      <div class="choices">${choices.map((name) => `<button type="button" class="${answers.kind === name ? "on" : ""}" data-do="pick" data-value="${name}" aria-pressed="${answers.kind === name}"><b>${name}</b><span>${KINDS[name]}</span></button>`).join("")}</div>`,
    { pick: (name) => { answers.kind = name; saveCache(); GAMES.kind(box); } });
  },

  // 한 장씩 넘기는 카드: 경험, 사진 미션, 역할 캐스팅
  deck(box, screen) {
    if (screen.deck === "experience") {
      showDeck(box, "experience", experienceCards(), ([text, reverse]) => `<p class="card-note">${reverse ? "거꾸로 카드. 안 해 본 사람이 손을 듭니다" : "해 본 사람은 손을 듭니다"}</p><p class="big">${text}</p>`);
    } else if (screen.deck === "photo") {
      const cards = [PHOTOS[0], ...shuffleForTeam(PHOTOS.slice(1), "photo").slice(0, 3)];
      showDeck(box, "photo", cards, (text) => `<p class="card-note">1분 동안 조용히 고르세요</p><p class="big">${text}</p>`);
    } else {
      showDeck(box, "casting", CASTINGS, ([scene, roles]) => `<p class="big">${scene}</p><ul class="roles">${roles.map((role) => `<li>${role}</li>`).join("")}</ul>`);
    }
  },

  // 텔레파시: 문제마다 점수를 누르면 다음 문제로 넘어가고, 마지막에 합을 보여 줍니다
  telepathy(box, screen) {
    const list = screen.list === "first" ? TELEPATHY : TELEPATHY_AGAIN;
    const answers = answersNow();
    const now = state();
    if (!now.scores) now.scores = [];
    const at = now.scores.length;
    const total = now.scores.reduce((sum, score) => sum + score, 0);
    const before = screen.list === "again" ? (current.answers[3] || {}).tele : "";
    if (at === list.length) {
      answers[screen.save] = String(total);
      saveCache();
      setTurn();
      const line = !before ? (screen.list === "again" ? "" : "여섯 번째 날, 이 휴대폰으로 다시 도전합니다.") : total > Number(before) ? `${before}점에서 ${total}점으로. 21일 사이에 서로를 더 알게 됐습니다.` : `${before}점에서 ${total}점으로. 여전히 서로 다른 세 사람입니다. 그래서 재미있었습니다.`;
      draw(box, `<div class="card"><p class="card-note">우리 팀의 텔레파시</p><p class="huge">${total}점</p><p>${line}</p></div><button type="button" class="text-button" data-do="reset">처음부터 다시</button>`,
        { reset: () => { now.scores = []; saveCache(); GAMES.telepathy(box, screen); } });
      return;
    }
    const buttons = [["모두 달라요", 0], ["둘이 같아요", 1], ["셋이 같아요", 3]];
    draw(box, `<div class="card table"><p class="card-note">${at + 1} / ${list.length} · 지금까지 ${total}점${before ? ` · 지난 기록 ${before}점` : ""}</p><p class="big">${list[at]}</p></div>
      <div class="scores three">${buttons.map(([label, score]) => `<button type="button" class="button quiet" data-do="score" data-value="${score}">${label}</button>`).join("")}</div>
      ${at ? `<button type="button" class="text-button" data-do="undo">방금 누른 점수 되돌리기 (${now.scores[at - 1]}점)</button>` : ""}`,
    { score: (value) => { now.scores.push(Number(value)); saveCache(); GAMES.telepathy(box, screen); }, undo: () => { now.scores.pop(); saveCache(); GAMES.telepathy(box, screen); } });
    setTurn(STOP);
  },

  // 숫자 줄 세우기: 누르고 있는 동안에만 내 숫자가 보입니다
  number(box) {
    showDeck(box, "round", LINEUPS, ([topic, low, high], round) => `<p class="big">${topic}</p><p class="scale"><span>1 · ${low}</span><span>100 · ${high}</span></p>
      <button type="button" class="secret" data-number="${lineupNumbers(round)[mySeat() - 1]}">누르고 있으면 내 숫자가 보입니다</button>`);
    // 카드를 넘길 때마다 단추가 새로 그려지므로, 바깥 상자에서 한 번만 듣습니다
    if (box.dataset.ready) return;
    box.dataset.ready = "1";
    const show = (event) => {
      const secret = event.target.closest(".secret");
      if (!secret) return;
      event.preventDefault();
      secret.textContent = secret.dataset.number;
      secret.classList.add("open");
    };
    const hide = () => box.querySelectorAll(".secret.open").forEach((secret) => { secret.textContent = "누르고 있으면 내 숫자가 보입니다"; secret.classList.remove("open"); });
    box.addEventListener("pointerdown", show);
    box.addEventListener("keydown", (event) => { if (event.key === " " || event.key === "Enter") show(event); });
    box.addEventListener("keyup", hide);
    box.addEventListener("contextmenu", (event) => event.preventDefault());
    ["pointerup", "pointerleave", "pointercancel"].forEach((name) => box.addEventListener(name, hide));
  },

  // 조각 단서: 내 자리의 단서만 보여 줍니다
  clue(box) {
    const seat = mySeat();
    const mine = CLUES[seat - 1];
    draw(box, `<div class="card"><p class="card-note">${seat}번 자리의 단서. 보여 주지 말고 말로만 전하세요</p><ol class="clues">${mine.map((text) => `<li>${text}</li>`).join("")}</ol></div>
      <p id="reveal" class="hint" aria-live="polite"></p>
      <div class="scores"><button type="button" class="button quiet" data-do="hint">힌트 보기</button><button type="button" class="button quiet" data-do="answer">정답 보기</button></div>`, {
      hint: () => (box.querySelector("#reveal").textContent = CLUE_HINT),
      answer: (_, button) => {
        // 실수로 누르지 않게 한 번 더 확인합니다
        if (button.dataset.sure) box.querySelector("#reveal").textContent = CLUE_ANSWER;
        else { button.dataset.sure = "1"; button.textContent = "정말 볼까요?"; }
      },
    });
  },

  // 말 없이 그리기: 시작을 누르면 90초 동안 제시어가 나오고 맞힌 개수를 셉니다
  draw(box) {
    const size = DRAWINGS.length / TEAM_SIZE;
    const words = shuffleForTeam(DRAWINGS, "draw").slice((mySeat() - 1) * size, mySeat() * size);
    let at = 0;
    let score = 0;
    const end = () => { clearInterval(timerId); draw(box, `<div class="card"><p class="card-note">내가 그리고 팀이 맞힌 개수</p><p class="huge">${score}개</p><p>가장 헷갈렸던 그림이 무엇이었는지 물어보세요.</p></div>`); };
    const step = (hit) => { score += hit; at += 1; if (at >= words.length) end(); else box.querySelector(".big").textContent = words[at]; };
    draw(box, `<div class="card"><p class="card-note">내 차례가 되면 누르세요. 화면은 나만 봅니다</p><button type="button" class="button" data-do="start">그리기 시작</button></div>`, {
      start: () => {
        draw(box, `<div class="card table"><p id="clock"></p><p class="big">${words[0]}</p></div><div class="scores"><button type="button" class="button quiet" data-do="skip">넘기기</button><button type="button" class="button" data-do="hit">맞혔다</button></div>`,
          { skip: () => step(0), hit: () => step(1) });
        toggleTimer(box.querySelector("#clock"), 1.5, end);
      },
    });
  },

  // 내가 아는 나: 칭호를 받기 전에, 내가 생각하는 나를 하나 골라 둡니다
  self(box) {
    const answers = answersNow();
    draw(box, `<div class="choices">${TITLES.map(([name, text]) => `<button type="button" class="${answers.self === name ? "on" : ""}" aria-pressed="${answers.self === name}" data-do="pick" data-value="${name}"><b>${name}</b><span>${text}</span></button>`).join("")}</div>`,
      { pick: (name) => { answers.self = name; saveCache(); GAMES.self(box); } });
  },

  // 숨은 기록: 21일 동안 고른 답을 맞대어 찾은 기록을 한 장씩 엽니다. 연 장수는 기억해 두어 화면을 넘겨도 다시 닫히지 않습니다
  hidden(box) {
    const now = state();
    const records = hiddenRecords();
    if (!records.length) {
      draw(box, `<div class="card"><p>맞대 볼 기록이 아직 모자랍니다. 앞 회차를 이 코드로 마치면 여기에 나타납니다.</p></div>`);
      return;
    }
    const opened = Math.min(now.hidden || 0, records.length);
    const cards = records.slice(0, opened).map((record) => recordCard(record)).join("");
    const next = opened < records.length
      ? `<button type="button" class="button wide" data-do="open">${opened ? "다음 기록 열기" : "첫 번째 기록 열기"} (${opened + 1} / ${records.length})</button>`
      : `<p class="hint center">모두 열었습니다. 가장 놀란 한 장을 골라 두세요.</p>`;
    draw(box, cards + next, { open: () => { now.hidden = opened + 1; saveCache(); GAMES.hidden(box); } });
  },

  // 모은 카드 보여 주기: only 에 적힌 종류만 크게 보여 줍니다
  cards(box, screen) {
    const cards = myCards();
    const groups = screen.only.map((key) => cards[key]).filter(([, list]) => list.length);
    draw(box, `<div class="card mine">${groups.map(([name, list]) => `<p class="card-note">${name}</p>${list.map((text) => `<p class="big">${escapeHtml(text)}</p>`).join("")}`).join("") || `<p>아직 모은 카드가 없습니다.</p>`}</div>`);
  },

  // 칭호 고르기: 하나를 누르면 크게 보여 줍니다. 주인공이 바뀌면 다시 고릅니다
  give(box) {
    draw(box, `<p class="hint">주인공에게 어울리는 칭호를 하나 누르세요. 내가 주인공일 때는 기다립니다.</p>
      <div class="choices">${TITLES.map(([name, text], i) => `<button type="button" data-do="pick" data-value="${i}"><b>${name}</b><span>${text}</span></button>`).join("")}</div>`, {
      pick: (value) => {
        draw(box, `<div class="card flip"><p class="card-note">내가 주는 칭호</p><p class="big">${TITLES[value][0]}</p><p>${TITLES[value][1]}</p></div><button type="button" class="button quiet" data-do="again">다른 칭호 고르기 / 다음 주인공</button>`, { again: () => GAMES.give(box) });
        box.scrollIntoView({ block: "center" });
      },
    });
  },

  // 두 개 고르기: 받은 칭호나 산 가치 가운데 인증서에 넣을 것
  choose(box, screen) {
    const answers = answersNow();
    let list = TITLES;
    if (screen.from === "values") {
      // 경매에서 두 장 이상 샀으면 산 것만 보여 줍니다. 다른 휴대폰에서 고칠 때처럼 산 기록이 없으면 모든 카드를 보여 줍니다
      const won = Object.keys(auctionState().won);
      list = won.length >= 2 ? VALUES.filter(([word]) => won.includes(word)) : VALUES;
    }
    const picked = screen.save.map((key) => answers[key]).filter((name) => list.some(([word]) => word === name));
    // 경매를 다시 해서 목록에 없는 옛 답이 남아 있으면 지웁니다
    screen.save.forEach((key, i) => (answers[key] = picked[i] || ""));
    const before = screen.from === "titles" && answers.self ? `<p class="todo"><span>칭호를 받기 전, 내가 고른 나</span>${answers.self}</p>` : "";
    draw(box, `${before}<p class="hint" aria-live="polite">${picked.length} / 2</p><div class="choices">${list.map(([name, text]) => `<button type="button" class="${picked.includes(name) ? "on" : ""}" data-do="pick" data-value="${name}" aria-pressed="${picked.includes(name)}"><b>${name}</b><span>${text}</span></button>`).join("")}</div>`, {
      pick: (name) => {
        // 이미 고른 것은 빼고, 두 개가 찼으면 먼저 고른 것을 밀어냅니다
        const next = picked.includes(name) ? picked.filter((item) => item !== name) : [...picked, name].slice(-2);
        screen.save.forEach((key, i) => (answers[key] = next[i] || ""));
        saveCache();
        GAMES.choose(box, screen);
      },
    });
  },

  // 한 줄 적기: 희귀 경험, 나의 기록 이름. from 이 있으면 오늘 나온 카드를 눌러 채울 수 있습니다
  write(box, screen) {
    const answers = answersNow();
    const fields = screen.fields.map(([key, label, hint]) => `<label class="field"><span>${label}</span><input type="text" maxlength="${key === "record" ? 40 : 50}" data-key="${key}" placeholder="${hint}" value="${escapeHtml(answers[key] || "")}"></label>`).join("");
    const cards = screen.from === "experience" ? `<details class="pick"><summary>오늘 나온 카드에서 고르기</summary><div class="choices">${experienceCards().map(([text]) => `<button type="button" data-do="pick" data-value="${text}">${text}</button>`).join("")}</div></details>` : "";
    draw(box, fields + cards, {
      // 비어 있는 첫 칸에 넣습니다. 모두 찼으면 마지막 칸을 바꿉니다
      pick: (text) => {
        const keys = screen.fields.map(([key]) => key);
        const key = keys.find((name) => !answers[name]) || keys[keys.length - 1];
        answers[key] = text;
        saveCache();
        GAMES.write(box, screen);
        box.querySelector(`[data-key="${key}"]`).focus();
      },
    });
    box.querySelectorAll("input").forEach((input) => input.addEventListener("input", () => { answers[input.dataset.key] = input.value.trim(); saveCache(); }));
  },

  // 경매 미리 보기: 오늘 나오는 카드를 모두 보여 줍니다
  preview(box) {
    box.innerHTML = `<ul class="values">${VALUES.map(([word, text]) => `<li><b>${word}</b><span>${text}</span></li>`).join("")}</ul>`;
  },

  // 경매: 값을 정하고 → 크게 보여 주고 → 결과를 누릅니다
  auction(box) {
    const auction = auctionState();
    const cards = shuffleForTeam(VALUES, "auction");
    const left = coinsLeft();
    const limit = Math.min(left, BID_LIMIT);
    // 방금 남긴 결과를 되돌려 앞 카드로 갑니다
    const undoLast = () => {
      const last = auction.log.pop();
      delete auction.won[last];
      delete auction.lost[last];
      auction.at -= 1;
      recordBids();
      saveCache();
      GAMES.auction(box);
    };
    const lastWord = auction.log[auction.log.length - 1];
    const lastText = !lastWord ? "" : lastWord in auction.won ? `${lastWord} 카드를 ${auction.won[lastWord]}코인에 샀습니다` : lastWord in auction.lost ? `${lastWord} 카드를 아깝게 놓쳤습니다` : `${lastWord} 카드를 지나갔습니다`;
    const undoLine = lastWord ? `<p class="undo">${lastText} <button type="button" class="text-button" data-do="undoLast">되돌리기</button></p>` : "";
    if (auction.at >= cards.length) {
      setTurn();
      const won = Object.entries(auction.won).map(([word, coin]) => `<li><b>${word}</b><span>${coin}코인</span></li>`).join("");
      draw(box, `<div class="card"><p class="card-note">경매가 끝났습니다. 남은 코인 ${left}</p>${won ? `<ul class="values">${won}</ul>` : `<p>산 카드가 없습니다. 다음은 떨이 장터입니다.</p>`}</div>${undoLine}<button type="button" class="text-button" data-do="reset">경매를 처음부터 다시</button>`,
        { undoLast, reset: () => { state().auction = null; recordBids(); saveCache(); GAMES.auction(box); } });
      return;
    }
    const [word, text] = cards[auction.at];
    const head = `<p class="card-note">${auction.at + 1} / ${cards.length} · 내 코인 ${left}</p><p class="big">${text}</p><p class="word">${word}</p>`;
    // 한 카드의 결과를 남기고 다음 카드로 넘어갑니다
    const result = (kind, bid) => { if (kind) auction[kind][word] = bid; auction.log.push(word); auction.at += 1; recordBids(); saveCache(); GAMES.auction(box); };
    setTurn(STOP);
    let bid = 0;
    const ask = () => {
      draw(box, `<div class="card">${head}</div><p class="bid" aria-live="polite">${bid}</p>
        <div class="bids">${[-10, -1, 1, 10].map((step) => `<button type="button" class="button quiet" data-do="add" data-value="${step}">${step > 0 ? "+" : "−"}${Math.abs(step)}</button>`).join("")}</div>
        <p class="hint center">한 장에 ${limit}코인까지 걸 수 있습니다</p>
        <button type="button" class="button wide" data-do="set">이 값으로 정하고 엎어 놓기</button>${undoLine}`, {
        undoLast,
        add: (step) => { bid = Math.min(limit, Math.max(0, bid + Number(step))); box.querySelector(".bid").textContent = bid; },
        set: () => draw(box, `<div class="card flip"><p class="card-note">${word}에 건 값</p><p class="huge">${bid}</p></div>
          <div class="scores"><button type="button" class="button" data-do="won" ${bid ? "" : "disabled"}>내가 샀다</button><button type="button" class="button quiet" data-do="lost" ${bid ? "" : "disabled"}>두 번째였다, 아깝다</button><button type="button" class="button quiet" data-do="pass">지나갔다</button></div>
          <button type="button" class="text-button" data-do="undo">값 다시 정하기</button>`,
        { won: () => result("won", bid), lost: () => result("lost", bid), pass: () => result("", 0), undo: ask }),
      });
    };
    ask();
  },

  // 떨이 장터: 두 장이 안 되는 사람이 놓친 카드나 팔리지 않은 카드를 코인 없이 가져갑니다
  market(box) {
    const auction = auctionState();
    const won = Object.keys(auction.won);
    // 장터에서 가져온 카드(값이 0)를 모두 돌려놓습니다
    const taken = won.filter((word) => auction.won[word] === 0);
    const back = taken.length ? `<button type="button" class="text-button" data-do="back">가져온 카드 다시 고르기 (${taken.join(", ")})</button>` : "";
    const giveBack = () => { taken.forEach((word) => delete auction.won[word]); recordBids(); saveCache(); GAMES.market(box); };
    if (won.length >= 2) {
      draw(box, `${sayLines(`나는 카드가 ${won.length}장 있습니다. 카드가 적은 사람이 고르는 동안 기다려 주세요. 다 고르면, 남은 코인이 가장 많은 분은 무엇을 위해 아껴 두었는지 들려주세요.`)}${back}`, { back: giveBack });
      return;
    }
    // 아깝게 놓친 카드를 앞에 보여 줍니다
    const rest = VALUES.filter(([word]) => !won.includes(word)).sort((a, b) => (auction.lost[b[0]] || 0) - (auction.lost[a[0]] || 0));
    draw(box, `${sayLines("카드가 두 장이 될 때까지, 마음이 가는 카드를 코인 없이 가져가세요. 다른 사람이 산 카드와 같아도 됩니다.")}<p class="hint">${won.length} / 2</p>
      <div class="choices">${rest.map(([word, text]) => `<button type="button" data-do="take" data-value="${word}"><b>${word}${auction.lost[word] ? ` · 아깝게 놓침` : ""}</b><span>${text}</span></button>`).join("")}</div>${back}`,
    { back: giveBack, take: (word) => { auction.won[word] = 0; recordBids(); saveCache(); GAMES.market(box); } });
  },

  // 딜레마: 고르고 엎어 놓습니다
  dilemma(box) {
    const now = state();
    if (!now.dilemma) now.dilemma = { at: 0, picks: {} };
    const { at, picks } = now.dilemma;
    const go = (step) => { now.dilemma.at = at + step; saveCache(); GAMES.dilemma(box); };
    draw(box, `<div class="versus tall">${DILEMMAS[at].map((text, i) => `<button type="button" class="${picks[at] === i ? "on" : ""}" data-do="pick" data-value="${i}" aria-pressed="${picks[at] === i}">${text}</button>`).join("")}</div>
      ${deckNav(at, DILEMMAS.length, "문제")}`,
    { pick: (value) => { picks[at] = Number(value); answersNow().dilemma = DILEMMAS.map((_, i) => (i in picks ? picks[i] : "")).join(","); saveCache(); GAMES.dilemma(box); }, back: () => go(-1), stop: () => move(1) });
    if (at < DILEMMAS.length - 1) setTurn("다음 문제", () => go(1));
    else setTurn();
  },

  // 인증서에 들어갈 내용을 보여 주고, 놓쳐서 아쉬운 가치로 바꿀 수 있게 합니다
  confirm(box) {
    const item = (number, key) => (current.answers[number] || {})[key] || "";
    const lost = ((current.play[4] || {}).auction || { lost: {} }).lost;
    const answers = answersNow();
    const values = [item(4, "value1"), answers.missed || item(4, "value2")];
    // 가장 높은 값을 걸었다가 놓친 가치 하나
    const missed = Object.keys(lost).filter((word) => !values.includes(word)).sort((a, b) => lost[b] - lost[a])[0];
    const rows = [["기록 이름", item(5, "record")], ["강점", [item(3, "title1"), item(3, "title2")].join(", ")], ["가치", values.join(", ")], ["희귀 경험", [item(2, "rare1"), item(2, "rare2")].filter(Boolean).join(", ")]];
    draw(box, `<dl class="summary">${rows.map(([name, text]) => `<dt>${name}</dt><dd>${escapeHtml(text)}</dd>`).join("")}</dl>
      ${answers.missed ? `<p class="hint">놓쳐서 아쉬웠던 ‘${answers.missed}’ 카드를 넣었습니다.</p><button type="button" class="text-button" data-do="undo">원래 카드로 되돌리기</button>`
        : missed ? `<button type="button" class="button quiet" data-do="swap">‘${item(4, "value2")}’ 대신, 놓쳐서 아쉬운 ‘${missed}’ 카드 넣기</button>` : ""}`, {
      swap: () => {
        // 4회의 카드는 그대로 두고, 인증서에 넣을 두 번째 가치만 6회의 기록으로 남깁니다
        answers.missed = missed;
        saveCache();
        GAMES.confirm(box);
      },
      undo: () => { answers.missed = ""; saveCache(); GAMES.confirm(box); },
    });
  },

  // 다음 도전: 내 강점, 내 가치, 공통에서 한 장씩 세 장을 보여 주고 고치게 합니다
  challenge(box) {
    const answers = answersNow();
    const title = TITLES.find(([name]) => name === (current.answers[3] || {}).title1) || TITLES[0];
    const value = VALUES.find(([word]) => word === (current.answers[4] || {}).value1) || VALUES[0];
    const common = COMMON_CHALLENGES[Math.floor(seededRandom(`${current.team.code}:${current.personKey}`)() * COMMON_CHALLENGES.length)];
    const cards = [[`강점 · ${title[0]}`, title[2]], [`가치 · ${value[0]}`, value[2]], ["누구에게나", common]];
    draw(box, `${sayLines("내 카드에 맞춰 나온 세 장입니다. 하나를 고르고 낱말을 내 이야기로 고쳐도 됩니다.")}
      <div class="choices">${cards.map(([from, text], i) => `<button type="button" class="${answers.challenge === text ? "on" : ""}" aria-pressed="${answers.challenge === text}" data-do="pick" data-value="${i}"><span>${from}</span><b>${text}</b></button>`).join("")}</div>
      <label class="field"><span>나의 다음 도전</span><input type="text" maxlength="60" id="challenge" value="${escapeHtml(answers.challenge || "")}"></label>
      <label class="field"><span>언제까지</span><input type="date" id="until" value="${escapeHtml(answers.until || "")}"></label>`, {
      pick: (i) => { answers.challenge = cards[i][1]; if (!answers.until) answers.until = addDays(todayKST(), 30); saveCache(); GAMES.challenge(box); },
    });
    ["challenge", "until"].forEach((key) => box.querySelector(`#${key}`).addEventListener("input", (event) => { answers[key] = event.target.value.trim(); saveCache(); }));
  },

  // 회차의 끝: 얻은 카드, 자리마다 할 일, 다음 회차 예고
  finish(box) {
    const session = SESSIONS[playing - 1];
    const answers = answersNow();
    const cards = session.cards.map((key) => answers[key]).filter(Boolean);
    const now = state();
    const head = cards.length ? `<div class="card"><p class="card-note">${session.card === "기록 인증서" ? "내가 정한 다음 도전" : `오늘 얻은 ${session.card}`}</p>${cards.map((card) => `<p class="big">${escapeHtml(card)}</p>`).join("")}</div>` : "";
    // 마친 회차를 고칠 때는 모임의 마무리 안내 대신 저장 방법만 알려 줍니다
    if (now.solo) return draw(box, `${head}<p class="hint">아래 ‘이 회차 마치기’를 눌러야 저장됩니다.</p>`);
    // 할 일은 자리 번호로 나눕니다. 내 일만 밝게 보입니다
    const steps = [[0, "얻은 카드를 서로 보여 주며 오늘 가장 기억나는 순간을 한마디씩 나눕니다."], [2, "2번 자리는 사진 한 장을 단톡방에 올립니다. 오늘 가장 웃겼던 한마디를 사진 아래에 적어 주세요. 손이나 테이블만 찍어도 됩니다."]];
    if (session.next) steps.push([3, "3번 자리는 다음 모임의 장소를 찾아, 전날 단톡방에 알려 주세요."]);
    return draw(box, `${head}
      <ol class="steps">${steps.map(([seat, step]) => `<li class="${seat === mySeat() ? "on" : ""}">${step}</li>`).join("")}</ol>
      ${session.todo ? `<p class="todo"><span>다음에 만나기 전, 딱 한 가지</span>${session.todo}</p><p class="hint">${session.next}</p>` : sayLines(current.approved ? "마치기를 누르면 인증서가 열립니다. 21일 동안 함께해 주셔서 고맙습니다."
        : "마치기를 누르면 기록이 저장됩니다. 운영진이 확인하면 이 팀 화면에서 인증서를 그림으로 받을 수 있습니다. 21일 동안 함께해 주셔서 고맙습니다.")}`);
  },
};
