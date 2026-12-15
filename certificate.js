// ============================================================
// 여섯 번 동안 모은 카드로 인증서 그림을 그립니다.
// ============================================================

// 글자를 가운데 정렬로 여러 줄에 나눠 그리고, 다음 줄의 세로 위치를 돌려줍니다
function drawWrapped(ctx, text, centerX, y, maxWidth, lineHeight) {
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
  lines.forEach((item, index) => ctx.fillText(item, centerX, y + index * lineHeight));
  return y + lines.length * lineHeight;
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

// 인증서에 들어갈 글을 카드에서 모읍니다
function certificateTexts() {
  const item = (number, key) => (current.answers[number] || {})[key] || "";
  const titles = [item(3, "title1"), item(3, "title2")].filter(Boolean);
  const values = [item(4, "value1"), item(6, "missed") || item(4, "value2")].filter(Boolean);
  // "판을 짜는 사람, 웃음을 터뜨리는 사람이며," 처럼 이어지게 만듭니다
  const strength = titles.length ? `${titles.join(", ")}이며,` : "";
  const value = values.length === 2 ? `${withParticle(values[0], "과", "와")} ${withParticle(values[1], "을", "를")} 지키는 사람입니다.`
    : values.length ? `${withParticle(values[0], "을", "를")} 지키는 사람입니다.` : "";
  return { record: item(5, "record"), strength, value, rares: [item(2, "rare1"), item(2, "rare2")].filter(Boolean), finished: (current.done[SESSIONS.length] || {}).at || todayKST() };
}

// 캔버스에 인증서를 그립니다
async function drawCertificate(canvas) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height, center = W / 2;
  const serif = '"Noto Serif KR", serif', batang = '"Gowun Batang", "Noto Serif KR", serif';
  const text = certificateTexts();
  // 글꼴은 글자 묶음별로 나뉘어 내려옵니다. 인증서에 쓰일 글자를 모두 받은 뒤에 그려야 글자 모양이 고릅니다
  const all = `기록 인증서 님 이 사람은 넷 중 유일하게 함께한 세 사람이 보고 인정했습니다 년월일부터까지 ✦·,.“”0123456789${SITE.name}${SITE.program}${current.name}${current.team.name}${text.record}${text.strength}${text.value}${text.rares.join("")}`;
  await Promise.all([document.fonts.load(`900 60px ${serif}`, all), document.fonts.load(`700 30px ${batang}`, all)]);
  const logo = await loadImage("logo.png");

  // 종이 바탕과 두 겹 테두리
  ctx.fillStyle = "#fbf7ee";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#3b3e44";
  ctx.lineWidth = 8;
  ctx.strokeRect(44, 44, W - 88, H - 88);
  ctx.lineWidth = 2;
  ctx.strokeRect(64, 64, W - 128, H - 128);
  ctx.textAlign = "center";

  // 한 줄(또는 여러 줄)을 정한 글꼴과 색으로 그리는 도우미
  const write = (value, y, { size = 34, font = batang, color = "#2b2d31", gap = 1.6, width = W - 260 } = {}) => {
    ctx.font = `${font === serif ? 900 : 700} ${size}px ${font}`;
    ctx.fillStyle = color;
    return drawWrapped(ctx, value, center, y, width, size * gap);
  };
  const soft = "#6b6a66";
  write(`✦  ${SITE.year} ${SITE.name} · ${SITE.program}  ✦`, 176, { size: 30, color: "#3b3e44" });
  write("기록 인증서", 296, { size: 84, font: serif });
  write(`${current.name} 님`, 404, { size: 44, font: serif });
  // 기록 이름: 인증서의 중심
  let y = write(text.record, 540, { size: 62, font: serif, color: "#a8430f", gap: 1.38, width: W - 230 });
  y = write("이 사람은", y + 36, { size: 28, color: soft }) + 8;
  y = write(text.strength, y, { size: 36 });
  y = write(text.value, y, { size: 36 });
  if (text.rares.length) {
    y = write("넷 중 유일하게", y + 40, { size: 28, color: soft }) + 8;
    text.rares.forEach((rare) => { y = write(rare, y, { size: 36 }); });
  }

  // 아래쪽: 팀, 날짜, 도장처럼 찍은 로고
  const bottom = Math.max(y + 60, H - 390);
  write("함께한 세 사람이 보고 인정했습니다", bottom, { size: 28, color: soft });
  write(current.team.name, bottom + 52, { size: 32 });
  const [year, month, day] = text.finished.split("-").map(Number);
  write(`${year}년 ${month}월 ${day}일`, bottom + 104, { size: 28, color: soft });
  if (logo) {
    const size = 150, top = bottom + 140;
    ctx.save();
    ctx.beginPath();
    ctx.arc(center, top + size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logo, center - size / 2, top, size, size);
    ctx.restore();
  }
}

// 인증서 화면을 그립니다: 인증서 그림과 저장 단추
async function renderCertificate() {
  const view = document.querySelector("#team-view");
  view.innerHTML = `<button type="button" class="text-button" id="back">목록으로</button>
    <canvas id="certificate" width="1080" height="1620" role="img" aria-label="${escapeHtml(current.name)} 님의 기록 인증서"></canvas>
    <button type="button" class="button" id="download">그림으로 저장</button>`;
  view.querySelector("#back").addEventListener("click", renderDashboard);
  window.scrollTo(0, 0);
  const canvas = view.querySelector("#certificate");
  await drawCertificate(canvas);
  view.querySelector("#download").addEventListener("click", () => {
    // 그림을 파일로 바꿔 내려받게 합니다
    canvas.toBlob((blob) => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `모닥모닥_기록인증서_${current.name}.png`;
      link.click();
      URL.revokeObjectURL(link.href);
    }, "image/png");
  });
}
