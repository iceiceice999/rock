// Produce UTF-8 text for manual import. No file paths, remote references in diagrams or executable markup.
const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function palette(colors) {
  const list = colors.trim().split(/\s+/);
  if (!list.every(c => /^#[0-9a-f]{6}$/i.test(c))) throw Error('各色を #RRGGBB で指定してください。');
  const rgb = list.map(c => [1,3,5].map(i=>parseInt(c.slice(i,i+2),16)).join(' ')+'\t'+c);
  return {filename:'sky300.gpl',output:['GIMP Palette','Name: Sky300','Columns: '+list.length,'#',...rgb,''].join('\n')};
}

export function flashcard(front, back) {
  // Keep one record, suppress Anki directives, embedded media, MathJax/LaTeX and spreadsheet expressions.
  if ([front,back].some(s => /^[=+#@-]/.test(s.trim()) || /[\p{C}\p{Zl}\p{Zp}"<>[\]\\]/u.test(s))) {
    throw Error('カードには改行や埋め込みのないプレーンテキストを指定してください。');
  }
  return {filename:'sky300.txt',output:'#separator:Tab\n#html:false\n'+front.trim()+'\t'+back.trim()+'\n'};
}

export function flow(steps, format) {
  const nodes=steps.split('>').map(s=>s.trim());
  if (nodes.length<2 || nodes.length>6 || !nodes.every(s=>/^[\p{L}\p{M}\p{N} ー、。・()（）_-]{1,16}$/u.test(s))) {
    throw Error('各工程を16文字以内で、2〜6工程を > で区切ってください。');
  }
  if (format==='mermaid') {
    return {filename:'sky300.mmd',output:'flowchart LR\n  '+nodes.map((s,i)=>'s'+i+'["'+s+'"]').join(' --> ')+'\n'};
  }
  const cells=nodes.map((s,i)=>'<mxCell id="s'+i+'" value="'+xml(s)+'" style="rounded=1;html=0;" vertex="1" parent="1">'+
    '<mxGeometry x="40" y="'+(40+100*i)+'" width="240" height="48" as="geometry"/></mxCell>');
  const edges=nodes.slice(1).map((_,i)=>'<mxCell id="e'+i+'" edge="1" parent="1" source="s'+i+'" target="s'+(i+1)+'">'+
    '<mxGeometry relative="1" as="geometry"/></mxCell>');
  return {filename:'sky300.drawio',output:'<mxfile><diagram id="sky300" name="Flow"><mxGraphModel><root>'+
    '<mxCell id="0"/><mxCell id="1" parent="0"/>'+cells.join('')+edges.join('')+'</root></mxGraphModel></diagram></mxfile>\n'};
}

export function report(row,format) {
  if (row.excluded) throw Error('調査票の出力対象外です。');
  const title='Sky300 '+row.id+' '+row.name;
  const lines=[row.purpose, 'API・提供形態　'+row.api, '商用利用　'+row.commercial, '自動操作　'+row.automation,
    row.conditions, '確認日　'+row.checked, 'Sky300　'+(row.tools.join('、')||'端末内操作なし'), ...row.sources];
  if (format==='writer') {
    return {filename:'sky300-'+row.id+'.fodt',output:'<?xml version="1.0" encoding="UTF-8"?>\n'+
      '<office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '+
      'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3" '+
      'office:mimetype="application/vnd.oasis.opendocument.text"><office:body><office:text>'+
      '<text:h text:outline-level="1">'+xml(title)+'</text:h>'+lines.map(s=>'<text:p>'+xml(s)+'</text:p>').join('')+
      '</office:text></office:body></office:document>\n'};
  }
  const header=format==='obsidian'?'tags:\n  - sky300\nchecked: '+row.checked+'\n---\n\n# '+title:
    'title: '+JSON.stringify(title)+'\ndate: '+row.checked+'\n---';
  return {filename:'sky300-'+row.id+'.md',output:'---\n'+header+'\n\n'+lines.join('\n\n')+'\n'};
}
