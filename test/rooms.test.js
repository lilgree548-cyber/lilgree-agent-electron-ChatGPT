'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { members, plan, context } = require('../src/renderer/collab');
const team = [
  {id:'a', name:'甲', systemPrompt:'编辑', memory:'A-only'},
  {id:'b', name:'乙', systemPrompt:'研究', memory:'B-only'}
];
const room = {ids:['b','gone','b','a'], mode:'discuss', rounds:2};

test('Room preserves order and skips removed or duplicate members',()=>{
  assert.deepEqual(members(room,team),[team[1],team[0]]);
  assert.throws(()=>plan(room,team.slice(1)),/至少/);
  assert.deepEqual(plan(room,team).map(t=>t.id+t.round),['b1','a1','b2','a2']);
  assert.equal(plan({...room,rounds:1},team).length,2);
});

test('Coauthoring adds exactly one final turn by the selected editor',()=>{
  const create={...room,mode:'create',lead:'a'};
  const turns=plan(create,team);
  assert.deepEqual(turns.map(t=>t.id),['b','a','a']);
  assert.equal(turns.filter(t=>t.final).length,1);
  assert.equal(plan({...create,lead:'gone'},team).at(-1).id,'b');
  assert.match(context(create,team,[{role:'user',content:'写一份邀请函'}],turns.at(-1)).systemPrompt,/主笔/);
});

test('Shared history includes files and successful contributions, excludes diagnostics, tool logs and other agents’ private settings',()=>{
  const attachments=[{name:'brief.txt',kind:'text',text:'sample'}];
  const messages=[
    {role:'user',content:'写一个提案',attachments},
    {role:'assistant',content:'图书交换',speaker:team[0],stage:'第 1 轮'},
    {role:'assistant',content:'private error',failed:true},
    {role:'tool-note',content:'private log'},
    {role:'user',content:'换个标题'}
  ];
  const turn=plan(room,team)[0];
  const result=context(room,team,messages,turn);
  assert.doesNotMatch(JSON.stringify(result),/only|private|编辑/);
  assert.match(result.systemPrompt,/研究/);
  assert.deepEqual(result.history[0].attachments,attachments);
  assert.match(result.history[0].content,/甲 · 第 1 轮」图书交换/);
  assert.match(result.history[0].content,/当前任务：换个标题/);
  const enabled=context({...room,memory:true},team,messages,turn);
  assert.match(enabled.systemPrompt,/B-only/);
  assert.doesNotMatch(enabled.systemPrompt,/A-only/);
  assert.doesNotMatch(JSON.stringify(enabled.history),/only/);
});
