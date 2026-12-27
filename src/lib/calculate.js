'use strict';
/* Safe arithmetic evaluator (recursive descent, no eval). */
function calculate(expr) {
  const s = String(expr).replace(/\s+/g, '');
  if (!/^[0-9.+\-*/%^(),a-zA-Z]+$/.test(s)) throw new Error('表达式包含不支持的字符');
  let i = 0;
  const peek = () => s[i];
  function parseExpr() { let v = parseTerm(); while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = parseTerm(); v = op === '+' ? v + r : v - r; } return v; }
  function parseTerm() { let v = parseFactor(); while (peek() === '*' || peek() === '/' || peek() === '%') { const op = s[i++]; const r = parseFactor(); v = op === '*' ? v * r : op === '/' ? v / r : v % r; } return v; }
  function parseFactor() { let v = parseUnary(); while (peek() === '^') { i++; v = Math.pow(v, parseUnary()); } return v; }
  function parseUnary() { if (peek() === '-') { i++; return -parseUnary(); } if (peek() === '+') { i++; return parseUnary(); } return parseAtom(); }
  function parseAtom() {
    if (peek() === '(') { i++; const v = parseExpr(); if (s[i++] !== ')') throw new Error('括号不匹配'); return v; }
    const m = /^[0-9]*\.?[0-9]+/.exec(s.slice(i));
    if (m) { i += m[0].length; return parseFloat(m[0]); }
    const f = /^[a-zA-Z]+/.exec(s.slice(i));
    if (f) {
      const name = f[0]; i += name.length;
      const consts = { pi: Math.PI, e: Math.E };
      if (name in consts) return consts[name];
      const fns = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round };
      if (!(name in fns)) throw new Error('未知函数: ' + name);
      if (s[i++] !== '(') throw new Error(name + ' 后需要 (');
      const v = parseExpr(); if (s[i++] !== ')') throw new Error('括号不匹配');
      return fns[name](v);
    }
    throw new Error('无法解析: ' + s.slice(i));
  }
  const v = parseExpr();
  if (i !== s.length) throw new Error('表达式尾部无法解析: ' + s.slice(i));
  if (!Number.isFinite(v)) throw new Error('结果不是有限数');
  return v;
}

if(typeof module!=='undefined') module.exports=calculate;
