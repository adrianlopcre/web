const fnInput = document.getElementById("fnInput");
const xMinInput = document.getElementById("xMin");
const xMaxInput = document.getElementById("xMax");
const yMinInput = document.getElementById("yMin");
const yMaxInput = document.getElementById("yMax");
const analyzeBtn = document.getElementById("analyzeBtn");
const errorMsg = document.getElementById("errorMsg");
const reportEl = document.getElementById("report");
const canvas = document.getElementById("graphCanvas");
const ctx = canvas.getContext("2d");

const mathHelpers = {
  sec: function (v) { return 1 / Math.cos(v); },
  csc: function (v) { return 1 / Math.sin(v); },
  cot: function (v) { return 1 / Math.tan(v); },
  ln: function (v) { return Math.log(v); },
  log: function (v) { return Math.log10(v); },
  log2: function (v) { return Math.log2(v); }
};

function normalizeAbsBars(input) {
  let result = "";
  let open = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "|") {
      result += open ? ")" : "abs(";
      open = !open;
    } else {
      result += ch;
    }
  }
  if (open) {
    throw new Error("Falta cerrar una barra de valor absoluto '|'.");
  }
  return result;
}

function insertImplicitMultiplication(str) {
  let out = "";
  for (let i = 0; i < str.length; i++) {
    const cur = str[i];
    const next = str[i + 1];
    out += cur;
    if (!next) continue;

    const curIsDigit = cur >= "0" && cur <= "9";
    const curIsClose = cur === ")";
    const nextIsDigit = next >= "0" && next <= "9";
    const nextIsOpen = next === "(";
    const nextIsLetter = next >= "a" && next <= "z";

    if (curIsDigit && (nextIsOpen || nextIsLetter)) {
      out += "*";
    } else if (curIsClose && (nextIsDigit || nextIsOpen || nextIsLetter)) {
      out += "*";
    } else if (cur === "x" && nextIsOpen) {
      out += "*";
    }
  }
  return out;
}

function replaceWholeWord(str, word, replacement) {
  let result = "";
  let i = 0;
  while (i < str.length) {
    if (str.startsWith(word, i)) {
      const prev = i > 0 ? str[i - 1] : "";
      const next = i + word.length < str.length ? str[i + word.length] : "";
      const prevIsWord = (prev >= "a" && prev <= "z") || (prev >= "0" && prev <= "9") || prev === "_";
      const nextIsWord = (next >= "a" && next <= "z") || (next >= "0" && next <= "9") || next === "_";
      if (!prevIsWord && !nextIsWord) {
        result += replacement;
        i += word.length;
        continue;
      }
    }
    result += str[i];
    i++;
  }
  return result;
}

function compileExpression(raw) {
  let expr = normalizeAbsBars(raw.trim().toLowerCase());
  if (!expr) {
    throw new Error("Introduce una expresión matemática.");
  }

  expr = insertImplicitMultiplication(expr.replaceAll(" ", ""));
  expr = expr.replaceAll("^", "**");

  const nativeFns = [
    "asin", "acos", "atan", "sinh", "cosh", "tanh",
    "sin", "cos", "tan", "sqrt", "abs", "exp", "floor", "ceil", "round"
  ];
  for (let i = 0; i < nativeFns.length; i++) {
    const fn = nativeFns[i];
    expr = replaceWholeWord(expr, fn, "Math." + fn);
  }

  const helperFns = ["log2", "sec", "csc", "cot", "ln", "log"];
  for (let i = 0; i < helperFns.length; i++) {
    const fn = helperFns[i];
    expr = replaceWholeWord(expr, fn, "H." + fn);
  }

  expr = replaceWholeWord(expr, "pi", "Math.PI");
  expr = replaceWholeWord(expr, "e", "Math.E");

  const evaluator = new Function("x", "H", '"use strict"; return (' + expr + ");");
  const wrapped = function (x) {
    return evaluator(x, mathHelpers);
  };
  wrapped(1);
  return wrapped;
}

function tokenize(str) {
  const clean = normalizeAbsBars(str.replaceAll(" ", "").toLowerCase());
  const s = insertImplicitMultiplication(clean);
  const tokens = new Array();
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if ((ch >= "0" && ch <= "9") || ch === ".") {
      let num = ch;
      while (i + 1 < s.length && ((s[i + 1] >= "0" && s[i + 1] <= "9") || s[i + 1] === ".")) {
        num += s[++i];
      }
      tokens.push({ type: "num", val: parseFloat(num) });
    } else if (ch >= "a" && ch <= "z") {
      let id = ch;
      while (i + 1 < s.length && ((s[i + 1] >= "a" && s[i + 1] <= "z") || (s[i + 1] >= "0" && s[i + 1] <= "9"))) {
        id += s[++i];
      }
      tokens.push({ type: "id", val: id });
    } else if ("+-*/^()".includes(ch)) {
      tokens.push({ type: "op", val: ch });
    }
    i++;
  }
  return tokens;
}

function parseAST(tokens) {
  let pos = 0;
  const peek = function () { return tokens[pos]; };
  const consume = function () { return tokens[pos++]; };

  function parseExpr() {
    let node = parseTerm();
    while (peek() && (peek().val === "+" || peek().val === "-")) {
      const op = consume().val;
      node = { type: "bin", op: op, left: node, right: parseTerm() };
    }
    return node;
  }

  function parseTerm() {
    let node = parsePower();
    while (peek() && (peek().val === "*" || peek().val === "/")) {
      const op = consume().val;
      node = { type: "bin", op: op, left: node, right: parsePower() };
    }
    return node;
  }

  function parsePower() {
    let node = parseUnary();
    if (peek() && peek().val === "^") {
      consume();
      node = { type: "bin", op: "^", left: node, right: parsePower() };
    }
    return node;
  }

  function parseUnary() {
    if (peek() && peek().val === "-") {
      consume();
      return { type: "neg", arg: parseUnary() };
    }
    if (peek() && peek().val === "+") {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = consume();
    if (!t) throw new Error("Expresión incompleta");
    if (t.type === "num") return { type: "num", val: t.val };
    if (t.type === "id") {
      if (t.val === "x") return { type: "var" };
      if (t.val === "pi" || t.val === "e") return { type: "const", name: t.val };
      if (peek() && peek().val === "(") {
        consume();
        const arg = parseExpr();
        if (!peek() || peek().val !== ")") throw new Error("Paréntesis sin cerrar");
        consume();
        return { type: "call", fn: t.val, arg: arg };
      }
    }
    if (t.val === "(") {
      const expr = parseExpr();
      if (!peek() || peek().val !== ")") throw new Error("Paréntesis sin cerrar");
      consume();
      return expr;
    }
    throw new Error("Token inesperado");
  }

  return parseExpr();
}

function diffNode(n) {
  if (n.type === "num" || n.type === "const") {
    return { type: "num", val: 0 };
  }
  if (n.type === "var") {
    return { type: "num", val: 1 };
  }
  if (n.type === "neg") {
    return { type: "neg", arg: diffNode(n.arg) };
  }
  if (n.type === "bin") {
    const u = n.left;
    const v = n.right;
    const du = diffNode(u);
    const dv = diffNode(v);
    if (n.op === "+" || n.op === "-") {
      return { type: "bin", op: n.op, left: du, right: dv };
    }
    if (n.op === "*") {
      return {
        type: "bin",
        op: "+",
        left: { type: "bin", op: "*", left: du, right: v },
        right: { type: "bin", op: "*", left: u, right: dv }
      };
    }
    if (n.op === "/") {
      return {
        type: "bin",
        op: "/",
        left: {
          type: "bin",
          op: "-",
          left: { type: "bin", op: "*", left: du, right: v },
          right: { type: "bin", op: "*", left: u, right: dv }
        },
        right: { type: "bin", op: "^", left: v, right: { type: "num", val: 2 } }
      };
    }
    if (n.op === "^") {
      if (v.type === "num") {
        return {
          type: "bin",
          op: "*",
          left: {
            type: "bin",
            op: "*",
            left: { type: "num", val: v.val },
            right: { type: "bin", op: "^", left: u, right: { type: "num", val: v.val - 1 } }
          },
          right: du
        };
      }
      if (u.type === "const" && u.name === "e") {
        return { type: "bin", op: "*", left: n, right: dv };
      }
      return {
        type: "bin",
        op: "*",
        left: { type: "bin", op: "*", left: n, right: { type: "call", fn: "ln", arg: u } },
        right: dv
      };
    }
  }
  if (n.type === "call") {
    const u = n.arg;
    const du = diffNode(u);
    const chain = function (outer) {
      return { type: "bin", op: "*", left: outer, right: du };
    };
    if (n.fn === "sin") return chain({ type: "call", fn: "cos", arg: u });
    if (n.fn === "cos") return chain({ type: "neg", arg: { type: "call", fn: "sin", arg: u } });
    if (n.fn === "tan") return chain({ type: "bin", op: "^", left: { type: "call", fn: "sec", arg: u }, right: { type: "num", val: 2 } });
    if (n.fn === "ln") return { type: "bin", op: "/", left: du, right: u };
    if (n.fn === "log") {
      return {
        type: "bin",
        op: "/",
        left: du,
        right: { type: "bin", op: "*", left: u, right: { type: "call", fn: "ln", arg: { type: "num", val: 10 } } }
      };
    }
    if (n.fn === "log2") {
      return {
        type: "bin",
        op: "/",
        left: du,
        right: { type: "bin", op: "*", left: u, right: { type: "call", fn: "ln", arg: { type: "num", val: 2 } } }
      };
    }
    if (n.fn === "exp") return chain({ type: "call", fn: "exp", arg: u });
    if (n.fn === "sqrt") {
      return {
        type: "bin",
        op: "/",
        left: du,
        right: { type: "bin", op: "*", left: { type: "num", val: 2 }, right: { type: "call", fn: "sqrt", arg: u } }
      };
    }
    if (n.fn === "abs") {
      return {
        type: "bin",
        op: "/",
        left: { type: "bin", op: "*", left: u, right: du },
        right: { type: "call", fn: "abs", arg: u }
      };
    }
  }
  throw new Error("Derivada simbólica no soportada para esta estructura");
}

function simplify(n) {
  if (!n) return n;
  if (n.type === "neg") {
    const a = simplify(n.arg);
    if (a.type === "num") return { type: "num", val: -a.val };
    if (a.type === "neg") return a.arg;
return { type: "neg", arg: a };
}
if (n.type === "call") {
return { type: "call", fn: n.fn, arg: simplify(n.arg) };
}
if (n.type === "bin") {
const l = simplify(n.left);
const r = simplify(n.right);
if (l.type === "num" && r.type === "num") {
if (n.op === "+") return { type: "num", val: l.val + r.val };
if (n.op === "-") return { type: "num", val: l.val - r.val };
if (n.op === "") return { type: "num", val: l.val * r.val };
if (n.op === "/" && r.val !== 0) return { type: "num", val: l.val / r.val };
if (n.op === "^") return { type: "num", val: Math.pow(l.val, r.val) };
}
if (n.op === "+") {
if (l.type === "num" && l.val === 0) return r;
if (r.type === "num" && r.val === 0) return l;
}
if (n.op === "-") {
if (r.type === "num" && r.val === 0) return l;
if (l.type === "num" && l.val === 0) return simplify({ type: "neg", arg: r });
}
if (n.op === "") {
if ((l.type === "num" && l.val === 0) || (r.type === "num" && r.val === 0)) {
return { type: "num", val: 0 };
}
if (l.type === "num" && l.val === 1) return r;
if (r.type === "num" && r.val === 1) return l;
}
if (n.op === "/") {
if (l.type === "num" && l.val === 0) return { type: "num", val: 0 };
if (r.type === "num" && r.val === 1) return l;
}
if (n.op === "^") {
if (r.type === "num" && r.val === 0) return { type: "num", val: 1 };
if (r.type === "num" && r.val === 1) return l;
}
return { type: "bin", op: n.op, left: l, right: r };
}
return n;
}
function astToString(n, parentPrec) {
if (parentPrec === undefined) parentPrec = 0;
if (n.type === "num") return String(Math.round(n.val * 10000) / 10000);
if (n.type === "var") return "x";
if (n.type === "const") return n.name;
if (n.type === "neg") return "-" + astToString(n.arg, 3);
if (n.type === "call") {
if (n.fn === "abs") return "|" + astToString(n.arg, 0) + "|";
return n.fn + "(" + astToString(n.arg, 0) + ")";
}
if (n.type === "bin") {
const precMap = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 };
const prec = precMap[n.op] || 0;
const leftStr = astToString(n.left, prec);
const rightStr = astToString(n.right, prec + (n.op === "-" || n.op === "/" ? 1 : 0));
const res = leftStr + n.op + rightStr;
return prec < parentPrec ? "(" + res + ")" : res;
}
return "";
}
function computeSymbolicDerivative(raw) {
try {
const ast = parseAST(tokenize(raw));
const dAst = simplify(simplify(diffNode(ast)));
return astToString(dAst, 0);
} catch (e) {
return "Derivada numérica disponible (expresión compleja)";
}
}
function classifyFunction(raw) {
const s = normalizeAbsBars(raw.replaceAll(" ", "").toLowerCase());
const hasAbs = s.includes("abs(");
const hasTrig = ["sin(", "cos(", "tan(", "sec(", "csc(", "cot(", "asin(", "acos(", "atan("].some(function (k) {
return s.includes(k);
});
const hasLog = ["ln(", "log(", "log2("].some(function (k) {
return s.includes(k);
});
const hasExp = s.includes("exp(") || s.includes("e^");
const hasPoly = s.includes("x");
const tags = new Array();
if (hasAbs) tags.push("Valor Absoluto");
if (hasTrig) tags.push("Trigonométrica");
if (hasLog) tags.push("Logarítmica");
if (hasExp) tags.push("Exponencial");
if (s.includes("sqrt(")) tags.push("Radical");
if (s.includes("/")) tags.push("Racional");
if (tags.length > 1) return "Compuesta (" + tags.join(" + ") + ")";
if (tags.length === 1) return tags[0];
if (!hasPoly) return "Constante";
if (s.includes("x^3")) return "Polinómica cúbica (grado 3)";
if (s.includes("x^2")) return "Cuadrática (grado 2)";
if (s.includes("x^")) return "Polinómica de grado superior";
return "Lineal (grado 1)";
}
function formatNum(n) {
if (!Number.isFinite(n)) return "Indefinido";
const rounded = Math.round(n * 1000) / 1000;
return Object.is(rounded, -0) ? "0" : String(rounded);
}
function safeEval(f, x) {
try {
const val = f(x);
return typeof val === "number" && Number.isFinite(val) ? val : NaN;
} catch (e) {
return NaN;
}
}
function bisectRoot(f, a, b) {
let fa = safeEval(f, a);
let fb = safeEval(f, b);
if (!Number.isFinite(fa) || !Number.isFinite(fb)) return null;
for (let i = 0; i < 30; i++) {
const mid = (a + b) / 2;
const fm = safeEval(f, mid);
if (!Number.isFinite(fm)) return null;
if (Math.abs(fm) < 1e-7) return mid;
if (fa * fm < 0) {
b = mid;
fb = fm;
} else {
a = mid;
fa = fm;
}
}
return (a + b) / 2;
}
function addUnique(arr, val) {
if (!arr.some(function (v) { return Math.abs(v - val) < 0.03; })) {
arr.push(val);
}
}
function checkParity(f) {
const testPts = [0.6, 1.3, 2.1, 3.4];
let even = true;
let odd = true;
for (let i = 0; i < testPts.length; i++) {
const x = testPts[i];
const fx = safeEval(f, x);
const fmx = safeEval(f, -x);
if (!Number.isFinite(fx) || !Number.isFinite(fmx)) {
return "No simétrica (dominio asimétrico)";
}
if (Math.abs(fx - fmx) > 1e-4) even = false;
if (Math.abs(fx + fmx) > 1e-4) odd = false;
}
if (even) return "Par: f(-x) = f(x)";
if (odd) return "Impar: f(-x) = -f(x)";
return "Ni par ni impar";
}
function checkPeriodicity(f, raw) {
const s = raw.toLowerCase();
const hasTrig = ["sin(", "cos(", "tan(", "sec(", "csc(", "cot("].some(function (k) {
return s.includes(k);
});
if (!hasTrig) {
return "No periódica";
}
const candidatePeriods = [
{ label: "π (≈ 3.142)", val: Math.PI },
{ label: "2π (≈ 6.283)", val: 2 * Math.PI },
{ label: "π/2 (≈ 1.571)", val: Math.PI / 2 },
{ label: "4π (≈ 12.566)", val: 4 * Math.PI }
];
const samples = [0.4, 1.1, 2.5];
for (let i = 0; i < candidatePeriods.length; i++) {
const p = candidatePeriods[i];
const isPeriodic = samples.every(function (x) {
const a = safeEval(f, x);
const b = safeEval(f, x + p.val);
return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-4;
});
if (isPeriodic) return "Periódica · T = " + p.label;
}
return "Posiblemente periódica o cuasiperiódica";
}
function analyzeFunction(f, raw, xMin, xMax) {
const steps = 2500;
const dx = (xMax - xMin) / steps;
const normRaw = normalizeAbsBars(raw.toLowerCase());
const roots = new Array();
const extrema = new Array();
const discontinuities = new Array();
const nonDiffPoints = new Array();
let prevX = xMin;
let prevY = safeEval(f, prevX);
let prevSlope = null;
let definedCount = Number.isFinite(prevY) ? 1 : 0;
for (let i = 1; i <= steps; i++) {
const x = xMin + i * dx;
const y = safeEval(f, x);
if (Number.isFinite(y)) definedCount++;
if (
(Number.isFinite(prevY) && !Number.isFinite(y)) ||
(!Number.isFinite(prevY) && Number.isFinite(y)) ||
(Number.isFinite(prevY) && Number.isFinite(y) && Math.abs(y - prevY) > 40 && Math.sign(y) !== Math.sign(prevY))
) {
discontinuities.push(formatNum((prevX + x) / 2));
}
if (Number.isFinite(prevY) && Number.isFinite(y) && Math.abs(y - prevY) < 40) {
if (Math.abs(prevY) < 1e-4) {
addUnique(roots, prevX);
} else if (prevY * y < 0) {
const root = bisectRoot(f, prevX, x);
if (root !== null) addUnique(roots, root);
}
const slope = (y - prevY) / dx;
if (prevSlope !== null && prevSlope * slope < 0 && Math.abs(slope - prevSlope) < 100) {
const type = prevSlope > 0 ? "Máx" : "Mín";
extrema.push(type + " (" + formatNum(prevX) + ", " + formatNum(prevY) + ")");
const h = 1e-5;
const leftDeriv = (safeEval(f, prevX) - safeEval(f, prevX - h)) / h;
const rightDeriv = (safeEval(f, prevX + h) - safeEval(f, prevX)) / h;
if (Math.abs(rightDeriv - leftDeriv) > 0.2) {
addUnique(nonDiffPoints, prevX);
}
}
prevSlope = slope;
} else {
prevSlope = null;
}
prevX = x;
prevY = y;
}
const y0 = safeEval(f, 0);
const yIntercept = Number.isFinite(y0) ? "(0, " + formatNum(y0) + ")" : "No existe (indefinida en x = 0)";
const uniqueDisc = Array.from(new Set(discontinuities));
let domain = "ℝ (todos los reales)";
if (definedCount === 0) {
domain = "Sin puntos reales en el intervalo";
} else if (normRaw.includes("ln(") || normRaw.includes("log(") || normRaw.includes("log2(")) {
domain = "Restringido: argumento del logaritmo > 0";
} else if (normRaw.includes("sqrt(")) {
domain = "Restringido: radicando ≥ 0";
} else if (uniqueDisc.length > 0) {
domain = "ℝ \ { " + uniqueDisc.slice(0, 5).join(", ") + (uniqueDisc.length > 5 ? ", ..." : "") + " }";
}
let derivability = "Derivable en todo su dominio";
if (nonDiffPoints.length > 0) {
derivability = "No derivable en vértice(s): x ≈ " + nonDiffPoints.map(formatNum).join(", ");
} else if (uniqueDisc.length > 0) {
derivability = "No derivable en discontinuidades: x ≈ " + uniqueDisc.slice(0, 4).join(", ");
}
return {
derivative: computeSymbolicDerivative(raw),
derivability: derivability,
type: classifyFunction(raw),
domain: domain,
yIntercept: yIntercept,
roots: roots.length
? roots.slice(0, 6).map(function (r) { return "(" + formatNum(r) + ", 0)"; }).join(", ") + (roots.length > 6 ? " ..." : "")
: "Ninguna en el rango",
extrema: extrema.length ? extrema.slice(0, 4).join(" · ") : "Sin extremos locales detectados",
asymptotes: uniqueDisc.length
? "x ≈ " + uniqueDisc.slice(0, 4).join(", x ≈ ") + (uniqueDisc.length > 4 ? " ..." : "")
: "Ninguna en el rango",
parity: checkParity(f),
periodicity: checkPeriodicity(f, normRaw)
};
}
function drawGraph(f, xMin, xMax, yMin, yMax) {
const w = canvas.width;
const h = canvas.height;
ctx.clearRect(0, 0, w, h);
const toPxX = function (x) { return ((x - xMin) / (xMax - xMin)) * w; };
const toPxY = function (y) { return h - ((y - yMin) / (yMax - yMin)) * h; };
ctx.strokeStyle = "#1e293b";
ctx.lineWidth = 1;
for (let gx = Math.ceil(xMin); gx <= Math.floor(xMax); gx++) {
const px = toPxX(gx);
ctx.beginPath();
ctx.moveTo(px, 0);
ctx.lineTo(px, h);
ctx.stroke();
}
for (let gy = Math.ceil(yMin); gy <= Math.floor(yMax); gy++) {
const py = toPxY(gy);
ctx.beginPath();
ctx.moveTo(0, py);
ctx.lineTo(w, py);
ctx.stroke();
}
ctx.strokeStyle = "#64748b";
ctx.lineWidth = 1.5;
if (xMin <= 0 && xMax >= 0) {
const x0 = toPxX(0);
ctx.beginPath();
ctx.moveTo(x0, 0);
ctx.lineTo(x0, h);
ctx.stroke();
}
if (yMin <= 0 && yMax >= 0) {
const y0 = toPxY(0);
ctx.beginPath();
ctx.moveTo(0, y0);
ctx.lineTo(w, y0);
ctx.stroke();
}
ctx.strokeStyle = "#22d3ee";
ctx.lineWidth = 2.5;
ctx.beginPath();
let penDown = false;
let prevY = null;
const samples = w * 3;
const ySpan = yMax - yMin;
for (let i = 0; i <= samples; i++) {
const x = xMin + (i / samples) * (xMax - xMin);
const y = safeEval(f, x);
const jump = prevY !== null && Number.isFinite(y) && Math.abs(y - prevY) > ySpan * 1.5;
if (!Number.isFinite(y) || Math.abs(y) > ySpan * 6 || jump) {
penDown = false;
prevY = Number.isFinite(y) ? y : null;
continue;
}
const px = toPxX(x);
const py = toPxY(y);
if (!penDown) {
ctx.moveTo(px, py);
penDown = true;
} else {
ctx.lineTo(px, py);
}
prevY = y;
}
ctx.stroke();
}
function createCard(title, value, wide) {
const article = document.createElement("article");
article.className = wide ? "stat-card wide" : "stat-card";
const span = document.createElement("span");
span.className = "stat-title";
span.textContent = title;
const strong = document.createElement("strong");
strong.className = "stat-value";
strong.textContent = value;
article.appendChild(span);
article.appendChild(strong);
return article;
}
function run() {
errorMsg.hidden = true;
const raw = fnInput.value;
const xMin = Number(xMinInput.value);
const xMax = Number(xMaxInput.value);
const yMin = Number(yMinInput.value);
const yMax = Number(yMaxInput.value);
if (
!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMin >= xMax ||
!Number.isFinite(yMin) || !Number.isFinite(yMax) || yMin >= yMax
) {
errorMsg.textContent = "Los valores mínimos de los ejes X e Y deben ser menores que los máximos.";
errorMsg.hidden = false;
return;
}
try {
const f = compileExpression(raw);
const info = analyzeFunction(f, raw, xMin, xMax);
drawGraph(f, xMin, xMax, yMin, yMax);
reportEl.innerHTML = "";
reportEl.appendChild(createCard("Derivada f'(x)", info.derivative, true));
reportEl.appendChild(createCard("Derivabilidad", info.derivability, true));
reportEl.appendChild(createCard("Tipo de función", info.type, false));
reportEl.appendChild(createCard("Dominio", info.domain, false));
reportEl.appendChild(createCard("Corte con eje Y", info.yIntercept, false));
reportEl.appendChild(createCard("Raíces (cortes con eje X)", info.roots, false));
reportEl.appendChild(createCard("Extremos relativos / Vértices", info.extrema, false));
reportEl.appendChild(createCard("Asíntotas / Discontinuidades", info.asymptotes, false));
reportEl.appendChild(createCard("Paridad", info.parity, false));
reportEl.appendChild(createCard("Periodicidad", info.periodicity, false));
} catch (err) {
errorMsg.textContent = err.message;
errorMsg.hidden = false;
}
}
analyzeBtn.addEventListener("click", run);
fnInput.addEventListener("keydown", function (e) {
if (e.key === "Enter") run();
});
document.querySelectorAll(".chip").forEach(function (btn) {
btn.addEventListener("click", function () {
fnInput.value = btn.dataset.fn;
run();
});
});
run();