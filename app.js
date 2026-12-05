// ============================================================
// 사이트의 동작을 담당하는 코드입니다.
// 내용(이름, 팀, 회차)은 data.js 에 있고, 이 파일은 그것을 화면에 그립니다.
// ============================================================

// 오늘 날짜를 한국 시간 기준 "2026-12-05" 같은 글자로 돌려줍니다
function todayKST() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

// "2026-12-14" 를 "12월 14일(월)" 처럼 읽기 쉬운 글자로 바꿉니다
function formatDate(dateText) {
  const [year, month, day] = dateText.split("-").map(Number);
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  // 요일만 구하면 되므로 시간대 영향을 받지 않게 UTC 기준으로 계산합니다
  const weekday = weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${month}월 ${day}일(${weekday})`;
}

// 그 날짜의 회차가 열렸는지 알려 줍니다 (오늘이 그 날짜이거나 지났으면 열림)
function isOpen(dateText) {
  return dateText <= todayKST();
}

// 입력한 팀 코드에 해당하는 팀을 찾습니다. 대소문자와 앞뒤 빈칸은 무시합니다
function findTeam(code) {
  const cleaned = String(code || "").trim().toUpperCase();
  return TEAMS.find((team) => team.code.toUpperCase() === cleaned) || null;
}

// 글자를 화면에 안전하게 넣기 위해 특수 문자를 바꿉니다
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

// 모든 화면에 공통으로 들어가는 이름과 링크를 채웁니다
function fillCommon() {
  document.querySelectorAll("[data-site-name]").forEach((el) => (el.textContent = SITE.name));
  const insta = document.querySelector("[data-instagram]");
  if (insta) {
    if (SITE.instagramUrl) insta.href = SITE.instagramUrl;
    else insta.hidden = true;
  }
}

// 첫 화면: 신청 버튼, 마감일, 비용 안내를 채웁니다
function renderHome() {
  fillCommon();
  document.title = `${SITE.name} | ${SITE.region} 4인 3주 모임`;
  document.querySelector("[data-cost]").textContent = SITE.costText;
  document.querySelector("[data-until]").textContent = formatDate(SITE.recruitUntil);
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
}

// 회차 하나를 카드 모양의 HTML 로 만듭니다. 안 열린 회차는 날짜만 보여 줍니다
function sessionCard(session, index, dateText) {
  const number = index + 1;
  if (!isOpen(dateText)) {
    return `<div class="session locked">
      <div class="session-head"><span class="num">${number}회</span><span class="title">${escapeHtml(session.title)}</span></div>
      <p class="lock-note">${formatDate(dateText)}에 열립니다</p>
    </div>`;
  }
  const list = (items) => items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  return `<details class="session open-session">
    <summary><span class="num">${number}회</span><span class="title">${escapeHtml(session.title)}</span><span class="date">${formatDate(dateText)}</span></summary>
    <div class="session-body">
      <p class="week">${escapeHtml(session.week)}</p>
      <p>${escapeHtml(session.summary)}</p>
      <h4>모임에서 하는 일</h4><ul>${list(session.todo)}</ul>
      <h4>준비물</h4><ul>${list(session.bring)}</ul>
      <h4>미리 생각해 볼 질문</h4><p class="question">${escapeHtml(session.question)}</p>
      <h4>모임이 끝난 뒤</h4><p>${escapeHtml(session.after)}</p>
    </div>
  </details>`;
}

// 팀 화면: 팀 정보와 6회차 카드를 그립니다
function showTeam(team) {
  const opened = team.dates.filter(isOpen).length;
  document.querySelector("#team-enter").hidden = true;
  const view = document.querySelector("#team-view");
  view.hidden = false;
  view.innerHTML = `
    <h1>${escapeHtml(team.name)}</h1>
    <p class="team-meta">${escapeHtml(team.time)} · ${escapeHtml(team.place)}</p>
    <p class="team-progress">6회 중 ${opened}회가 열려 있습니다. 각 회차는 모임 날 0시에 열립니다.</p>
    <div class="sessions">${SESSIONS.map((session, i) => sessionCard(session, i, team.dates[i])).join("")}</div>
    <button type="button" class="link-button" id="team-leave">다른 팀 코드로 들어가기</button>`;
  document.querySelector("#team-leave").addEventListener("click", leaveTeam);
}

// 팀 코드를 이 기기에 기억해 둡니다. 저장이 막힌 브라우저에서도 멈추지 않게 합니다
function rememberCode(code) {
  try {
    localStorage.setItem("teamCode", code);
  } catch (error) {
    // 저장이 안 되면 다음에 코드를 다시 입력하면 됩니다
  }
}

// 기억해 둔 팀 코드를 읽습니다. 없거나 읽을 수 없으면 빈 글자를 돌려줍니다
function recallCode() {
  try {
    return localStorage.getItem("teamCode") || "";
  } catch (error) {
    return "";
  }
}

// 팀 화면에서 나와 코드 입력 화면으로 돌아갑니다
function leaveTeam() {
  try {
    localStorage.removeItem("teamCode");
  } catch (error) {
    // 지울 것이 없으면 그대로 진행합니다
  }
  document.querySelector("#team-view").hidden = true;
  document.querySelector("#team-enter").hidden = false;
  document.querySelector("#team-code").value = "";
}

// 코드 입력 폼을 제출했을 때: 팀을 찾으면 보여 주고, 없으면 안내 문구를 띄웁니다
function onCodeSubmit(event) {
  event.preventDefault();
  const code = document.querySelector("#team-code").value;
  const team = findTeam(code);
  const message = document.querySelector("#team-error");
  if (!team) {
    message.textContent = "팀 코드를 찾을 수 없습니다. 운영자에게 받은 코드를 다시 확인해 주세요.";
    return;
  }
  message.textContent = "";
  rememberCode(team.code);
  showTeam(team);
}

// 팀 화면 시작: 주소의 ?team=코드 나 기억해 둔 코드가 있으면 바로 들어갑니다
function renderTeamPage() {
  fillCommon();
  document.title = `우리 팀 | ${SITE.name}`;
  document.querySelector("#team-form").addEventListener("submit", onCodeSubmit);
  const fromAddress = new URLSearchParams(location.search).get("team");
  const team = findTeam(fromAddress || recallCode());
  if (team) {
    rememberCode(team.code);
    showTeam(team);
  }
}
