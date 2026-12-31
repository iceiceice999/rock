// SHA-256 pins the exact input files; the training branches are not interchangeable.
export const weights = Object.freeze({
 base:{label:'共通モデル',name:'main-base.gguf',bytes:527503840,sha:'411e0f945a5d57c63f33bcb5bfa4d5c2711d1ce28cb7635201ac0c311a7dfdf0'},
 design:{label:'② 設計',name:'eve-design-lora-v2.gguf',bytes:14564736,sha:'925daac9da4fb766ed08a1c23037b51f3e1f8e0b80d83ba660e54cf06c282f89'},
 extract:{label:'⑤ 抽出',name:'eve-extract-lora.gguf',bytes:14565056,sha:'a589d8091112c0d2529a50815a5c510e7f6ce4ea315efb8e4a6f67c261d91817'},
 update:{label:'B-D 会話の変更',name:'B-D.gguf',bytes:14565344,sha:'2523eed137a1c3f438e48b81eda698a900eef5d31f55866f00b1b29ab39033ce'}
})
