// ============================================================
// 여섯 번 동안 모은 카드로 인증서 그림을 그립니다.
// ============================================================

// 글자를 정한 너비에 맞춰 여러 줄로 나눕니다
function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  let line = "";
  // 띄어쓰기 단위로 나누되, 한 단어가 너무 길면 글자 단위로 끊습니다
  const pieces = String(text).split(" ").flatMap((word) => (ctx.measureText(word).width > maxWidth ? [...word] : [`${word} `]));
  pieces.forEach((piece) => {
    if (line && ctx.measureText((line + piece).trim()).width > maxWidth) {
      lines.push(line.trim());
      line = piece;
    } else {
      line += piece;
    }
  });
  if (line.trim()) lines.push(line.trim());
  return lines;
}

// 가운데 정렬로 여러 줄을 그리고 전체 높이를 돌려줍니다. paint 가 false 면 높이만 잽니다
function drawWrapped(ctx, text, centerX, y, maxWidth, lineHeight, paint = true) {
  let lines = wrapLines(ctx, text, maxWidth);
  // 마지막 줄에 한 낱말만 남지 않도록, 줄 수가 늘지 않는 만큼 너비를 좁혀 줄 길이를 고르게 합니다
  for (let width = maxWidth - 20; lines.length > 1 && width > maxWidth / 2; width -= 20) {
    const next = wrapLines(ctx, text, width);
    if (next.length > lines.length) break;
    lines = next;
  }
  if (paint) lines.forEach((item, index) => ctx.fillText(item, centerX, y + index * lineHeight));
  return lines.length * lineHeight;
}

// 그림을 불러옵니다. 불러오지 못하면 null 을 돌려줘 그림 없이 진행하게 합니다
function loadImage(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

// 낱말 뒤에 '과/와', '을/를' 가운데 맞는 것을 붙입니다 (받침이 있는지로 정합니다)
function withParticle(word, hasFinal, noFinal) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code <= 11171 && code % 28 ? hasFinal : noFinal);
}

// ---------- 숨은 기록 ----------
// 21일 동안 참가자가 직접 고른 답끼리 맞대어, 본인이 미처 몰랐을 모습을 찾습니다.
// 누구에게나 맞는 말은 쓰지 않습니다. 카드마다 어느 회차의 어떤 답에서 나왔는지 함께 적습니다

// 앞에 서서 이끄는 칭호, 처음 보는 사람들 사이에서 자리를 여는 칭호
const LEAD_TITLES = ["판을 짜는 사람", "첫발을 떼는 사람", "흔들릴 때 중심을 잡는 사람", "질문으로 막힌 곳을 뚫는 사람", "분위기에 불을 붙이는 사람"];
const OPEN_TITLES = ["분위기에 불을 붙이는 사람", "웃음을 터뜨리는 사람", "첫발을 떼는 사람"];

// 따옴표로 감싼 낱말 뒤에 받침에 맞는 조사를 붙입니다. 예: ‘안정’과
function quoted(word, hasFinal, noFinal) {
  return `‘${word}’${withParticle(word, hasFinal, noFinal).slice(word.length)}`;
}

// 숨은 기록 한 장을 카드로 그립니다. 닫는 따옴표와 바로 뒤의 조사가 다른 줄로 갈라지지 않게 이어 붙입니다
function recordCard(record, note = "") {
  const keep = (text) => escapeHtml(text).replace(/’(?=[가-힣])/g, "’\u2060");
  return `<div class="card record${note ? "" : " flip"}"><p class="card-note">${note}${record.from}</p><p class="big">${keep(record.head)}</p><p>${keep(record.text)}</p></div>`;
}

// 4회 경매 기록을 [{ word, coin, won }] 으로 돌려줍니다. 시트에 저장된 글이 없으면 이 휴대폰에 남은 기록을 씁니다
function auctionBids() {
  const saved = (current.answers[4] || {}).bids;
  if (saved) {
    return saved.split("|").filter(Boolean).map((part) => {
      const [word, coin, how] = part.split(":");
      return { word, coin: Number(coin) || 0, won: how === "샀음" };
    });
  }
  const auction = (current.play[4] || {}).auction;
  if (!auction) return [];
  return [...Object.entries(auction.won).map(([word, coin]) => ({ word, coin, won: true })), ...Object.entries(auction.lost).map(([word, coin]) => ({ word, coin, won: false }))];
}

// 4회 딜레마에서 고른 쪽(0 또는 1)을 문제 순서대로 돌려줍니다
function dilemmaPicks() {
  const saved = (current.answers[4] || {}).dilemma;
  if (saved) return saved.split(",").map((value) => (value === "" ? null : Number(value)));
  const picks = ((current.play[4] || {}).dilemma || {}).picks || {};
  return DILEMMAS.map((_, i) => (i in picks ? picks[i] : null));
}

// 숨은 기록을 가장 놀라운 것부터 세 장까지 돌려줍니다: [{ from: 근거, head: 큰 글, text: 풀이, short: 인증서에 넣을 한 줄 }]
function hiddenRecords() {
  const item = (number, key) => (current.answers[number] || {})[key] || "";
  const titles = [item(3, "title1"), item(3, "title2")].filter(Boolean);
  const values = [item(4, "value1"), item(6, "missed") || item(4, "value2")].filter(Boolean);
  const self = item(3, "self");
  const found = []; // [점수, 근거, 큰 글, 풀이, 인증서용 한 줄]. 점수가 높을수록 본인이 몰랐을 가능성이 큰 기록입니다
  const titleList = titles.map((title) => `‘${title}’`).join(", ");

  // 첫날 '길을 잃으면 따라간다'고 했는데, 두 사람은 앞에 서는 칭호를 준 경우
  const lead = titles.find((title) => LEAD_TITLES.includes(title));
  if (lead && item(1, "p12") === "오른쪽") {
    found.push([5, "1회 둘 중 하나 · 3회 칭호", "첫날, ‘따라간다’를 골랐습니다",
      `“셋이 길을 잃으면?”에 자신 있어 보이는 사람을 따라간다고 답했습니다. 그런데 세 번째 만남에서 두 사람은 ‘${lead}’이라는 칭호를 줬습니다. 앞에 서 있던 순간을 나만 못 봤던 셈입니다.`,
      `첫날엔 따라간다고 했지만 두 사람이 본 나는 ${lead}`]);
  } else if (lead && item(1, "p12") === "왼쪽") {
    found.push([2, "1회 둘 중 하나 · 3회 칭호", "첫날 한 말을 그대로 보여 줬습니다",
      `“셋이 길을 잃으면?”에 내가 앞장선다고 답했고 두 사람도 ‘${lead}’이라는 칭호를 줬습니다. 말한 대로 움직인 사람입니다.`,
      `첫날 말한 대로 앞에 선 ${lead}`]);
  }

  // 첫날 '말을 걸어 줄 때까지 기다린다'고 했는데, 자리를 여는 칭호를 받은 경우
  const open = titles.find((title) => OPEN_TITLES.includes(title) && !(title === lead && item(1, "p12") === "오른쪽"));
  if (open && item(1, "p11") === "오른쪽") {
    found.push([5, "1회 둘 중 하나 · 3회 칭호", "첫날, 먼저 말을 걸지 않는다고 했습니다",
      `아는 얼굴이 없는 모임에서는 말을 걸어 줄 때까지 간식을 먹는다고 골랐습니다. 그런데 처음 만난 두 사람이 본 나는 ‘${open}’이었습니다.`,
      `먼저 말을 걸지 않는다던 나를, 두 사람은 ${open}이라 불렀습니다`]);
  }

  // 밤에 지적 한마디가 떠오른다고 한 사람에게, 21일 동안 받은 말을 남깁니다
  if (titles.length && dilemmaPicks()[4] === 1) {
    found.push([5, "4회 딜레마 · 3회 칭호", "밤에 누우면 지적 한마디가 떠오른다고 했습니다",
      `그래서 적어 둡니다. 21일 동안 두 사람에게 받은 말은 ${titleList}입니다. 오늘 밤에는 이 말을 떠올려 주세요.`,
      `지적 한마디가 떠오르는 밤에는, ${titles.join(", ")}`]);
  }

  // 칭호를 받기 전에 혼자 고른 나와, 두 사람이 준 칭호
  if (self && titles.length) {
    if (!titles.includes(self)) {
      found.push([4, "3회 내가 아는 나 · 3회 칭호", `나는 ‘${self}’이라고 생각했습니다`,
        `칭호를 받기 전에 혼자 고른 나입니다. 두 사람의 눈에는 ${titleList}이 먼저 보였습니다. 내가 아는 나와 남이 본 나 사이에 이만큼의 거리가 있었습니다.`,
      `내가 고른 나는 ${self}, 두 사람이 본 나는 ${titles[0]}`]);
    } else {
      found.push([3, "3회 내가 아는 나 · 3회 칭호", "내가 아는 나를 두 사람도 봤습니다",
        `칭호를 받기 전에 혼자 고른 ‘${self}’을 두 사람도 칭호로 골랐습니다. 숨기지 않고 보여 준 모습입니다.`,
      `내가 아는 나와 두 사람이 본 나가 같았습니다`]);
    }
  }

  // 경매에서 가장 많이 건 곳과, 인증서에 넣은 가치
  const bids = auctionBids();
  const top = bids.reduce((best, bid) => (!best || bid.coin > best.coin ? bid : best), null);
  if (top && top.coin > 0 && values.length) {
    const valueList = values.length === 2 ? `${quoted(values[0], "과", "와")} ${quoted(values[1], "이었", "였")}` : quoted(values[0], "이었", "였");
    if (!values.includes(top.word)) {
      found.push([4, "4회 경매 · 4회 나의 가치", `가장 많이 건 곳은 ${quoted(top.word, "이었", "였")}습니다`,
        `경매에서 ${quoted(top.word, "에", "에")} ${top.coin}코인을 걸었습니다. 인증서에 넣은 가치는 ${valueList}습니다. 고민 끝에 고른 가치와 손이 먼저 간 가치가 달랐습니다.`,
      `${withParticle(values.join(", "), "을", "를")} 골랐지만 가장 많이 건 곳은 ${top.word}`]);
    } else {
      found.push([2, "4회 경매 · 4회 나의 가치", "말과 코인이 같은 곳을 가리켰습니다",
        `가장 많은 ${top.coin}코인을 ${quoted(top.word, "에", "에")} 걸었고 인증서에도 ${quoted(top.word, "이", "가")} 들어갑니다.`,
      `말과 코인이 같은 곳을 가리킨 사람, ${top.word}`]);
    }
  }
  const left = 100 - bids.filter((bid) => bid.won).reduce((sum, bid) => sum + bid.coin, 0);
  if (bids.length && left >= 40) {
    found.push([3, "4회 경매", `100코인 가운데 ${left}코인을 남겼습니다`,
      "한 장에 60코인까지 걸 수 있었지만 끝까지 다 쓰지 않았습니다. 아무 데나 걸지 않는 사람입니다.",
      `100코인 가운데 ${left}코인을 아껴 둔 사람`]);
  }

  // 같은 규칙으로 두 번 한 텔레파시 점수 (세 사람이 함께 낸 점수입니다)
  const first = item(3, "tele"), again = item(6, "tele2");
  if (first && again && Number(again) > Number(first)) {
    found.push([1, "3회 · 6회 텔레파시", `셋의 텔레파시가 ${first}점에서 ${again}점이 됐습니다`,
      "같은 규칙으로 두 번 했습니다. 처음 만난 세 사람이 같은 낱말을 떠올리기까지 걸린 시간입니다.",
      `셋의 텔레파시 ${first}점에서 ${again}점으로`]);
  }

  // 점수가 높은 것부터 고르되, 칭호에서 나온 기록은 두 장까지만 넣어 여러 회차의 기록이 섞이게 합니다
  const picked = [];
  found.sort((a, b) => b[0] - a[0]).forEach((record) => {
    const fromTitles = picked.filter((one) => one[1].includes("칭호")).length;
    if (picked.length < 3 && !(record[1].includes("칭호") && fromTitles >= 2)) picked.push(record);
  });
  return picked.map(([, from, head, text, short]) => ({ from, head, text, short }));
}

// 인증서에 들어갈 글을 카드에서 모읍니다
function certificateTexts() {
  const item = (number, key) => (current.answers[number] || {})[key] || "";
  const titles = [item(3, "title1"), item(3, "title2")].filter(Boolean);
  // 놓쳐서 아쉬운 가치로 바꿨으면 두 번째 가치 대신 넣습니다. 같은 가치가 두 번 들어가지는 않게 합니다
  const values = [...new Set([item(4, "value1"), item(6, "missed") || item(4, "value2")].filter(Boolean))];
  // "판을 짜는 사람, / 웃음을 터뜨리는 사람이며" 처럼 강점마다 한 줄씩 이어지게 만듭니다
  const strengths = titles.map((title, i) => (i === titles.length - 1 ? `${title}이며` : `${title},`));
  const value = values.length === 2 ? `${withParticle(values[0], "과", "와")} ${withParticle(values[1], "을", "를")} 지키는 사람입니다.`
    : values.length ? `${withParticle(values[0], "을", "를")} 지키는 사람입니다.` : "";
  const hidden = (hiddenRecords()[0] || {}).short || "";
  return { record: item(5, "record"), strengths, value, hidden, rares: [item(2, "rare1"), item(2, "rare2")].filter(Boolean), finished: (current.done[SESSIONS.length] || {}).at || todayKST() };
}

// 캔버스에 인증서를 그립니다
async function drawCertificate(canvas) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height, center = W / 2;
  const serif = 'Hahmlet, "Pretendard Variable", serif';
  const ink = "#33211a", soft = "#7a6455", seal = "#a5330b";
  const text = certificateTexts();
  // 글꼴은 글자 묶음별로 나뉘어 내려옵니다. 인증서에 쓰일 글자를 모두 받은 뒤에 그려야 글자 모양이 고릅니다
  // 글꼴을 받지 못해도 휴대폰의 기본 명조로 그려서, 인증서가 비지 않게 합니다
  const all = `기록 인증서 님 이 사람은 함께한 사람 중 유일하게 두 사람이 보고 인정했습니다 년월일·,.“”0123456789${SITE.name}${SITE.program}${current.name}${current.team.name}${text.record}${text.strengths.join("")}${text.value}${text.rares.join("")}21일의 기록이 알려 준 것${text.hidden}`;
  await Promise.allSettled([document.fonts.load(`700 60px ${serif}`, all), document.fonts.load(`400 30px ${serif}`, all)]);
  const logo = await loadImage("logo.png");

  // 종이 바탕과 가는 테두리
  ctx.fillStyle = "#fbf1e4";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.textAlign = "center";

  // 한 줄(또는 여러 줄)을 정한 크기와 색으로 그리고, 다음 글의 세로 위치를 돌려줍니다. paint 가 false 면 높이만 잽니다
  const write = (value, y, { size = 34, bold = false, color = ink, gap = 1.6, width = W - 240 } = {}, paint = true) => {
    ctx.font = `${bold ? 700 : 400} ${size}px ${serif}`;
    ctx.fillStyle = color;
    return y + drawWrapped(ctx, value, center, y + size * gap * 0.72, width, size * gap, paint);
  };

  // 가운데 글: 기록 이름이 가장 크고, 그 아래에 강점, 가치, 희귀 경험이 옵니다. k 는 글자를 줄이는 비율
  const body = (top, k, paint) => {
    let y = write(`${current.name} 님의 기록`, top, { size: 34 * Math.max(k, 0.85), color: soft }, paint) + 14 * k;
    y = write(text.record, y, { size: 78 * k, bold: true, color: seal, gap: 1.34, width: W - 170 }, paint) + 44 * k;
    if (text.strengths.length || text.value) {
      y = write("이 사람은", y, { size: 28 * k, color: soft }, paint) + 4 * k;
      text.strengths.forEach((line) => { y = write(line, y, { size: 36 * k }, paint); });
      y = write(text.value, y, { size: 36 * k }, paint);
    }
    if (text.rares.length) {
      y = write("함께한 사람 중 유일하게", y + 36 * k, { size: 28 * k, color: soft }, paint) + 4 * k;
      text.rares.forEach((rare) => { y = write(rare, y, { size: 36 * k }, paint); });
    }
    if (text.hidden) {
      y = write("21일의 기록이 알려 준 것", y + 36 * k, { size: 28 * k, color: soft }, paint) + 4 * k;
      y = write(text.hidden, y, { size: 32 * k }, paint);
    }
    return y - top;
  };

  // 위쪽 이름표
  write(`${SITE.year} ${SITE.name} · ${SITE.program}`, 112, { size: 28, color: soft });
  write("기록 인증서", 160, { size: 46, bold: true });
  // 가운데 글이 넘치면 들어갈 때까지 글자를 조금씩 줄이고, 남는 높이는 위아래로 나눕니다
  const top = 284, bottom = H - 410;
  let k = 1;
  while (body(0, k, false) > bottom - top && k > 0.5) k -= 0.04;
  body(top + Math.max(0, bottom - top - body(0, k, false)) * 0.42, k, true);

  // 아래쪽: 팀, 날짜, 도장처럼 찍은 로고. 글의 길이와 관계없이 늘 같은 자리에 둡니다
  write("함께한 두 사람이 보고 인정했습니다", H - 376, { size: 28, color: soft });
  write(current.team.name, H - 328, { size: 34, bold: true });
  const [year, month, day] = text.finished.split("-").map(Number);
  write(`${year}년 ${month}월 ${day}일`, H - 270, { size: 28, color: soft });
  if (logo) {
    const size = 128, y = H - 208;
    ctx.save();
    ctx.beginPath();
    ctx.arc(center, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logo, center - size / 2, y, size, size);
    ctx.restore();
  }
}

// 인증서 화면을 그립니다: 인증서 그림과 저장 단추
async function renderCertificate() {
  const view = document.querySelector("#team-view");
  view.innerHTML = `<div class="cert-view"><button type="button" class="text-button" id="back">목록으로</button>
    <canvas id="certificate" width="1080" height="1620" role="img" aria-label="${escapeHtml(current.name)} 님의 기록 인증서. ${escapeHtml((current.answers[5] || {}).record || "")}"></canvas>
    <button type="button" class="button wide" id="download" disabled>인증서를 그리는 중…</button>
    ${hiddenRecords().map((record) => recordCard(record, "숨은 기록 · ")).join("")}</div>`;
  view.querySelector("#back").addEventListener("click", renderDashboard);
  window.scrollTo(0, 0);
  const canvas = view.querySelector("#certificate");
  const button = view.querySelector("#download");
  await drawCertificate(canvas);
  button.disabled = false;
  button.textContent = "그림으로 저장";
  button.addEventListener("click", () => canvas.toBlob((blob) => saveImage(blob, `모닥모닥_기록인증서_${current.name}.png`), "image/png"));
}

// 그림을 저장합니다. 휴대폰에서는 공유 창을 열어 사진첩이나 카톡으로 바로 보낼 수 있게 하고, 안 되면 파일로 내려받습니다
async function saveImage(blob, name) {
  const file = new File([blob], name, { type: "image/png" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      // 공유 창을 닫은 것이면 그대로 끝내고, 열지 못한 것이면 아래에서 내려받습니다
      if (error.name === "AbortError") return;
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
