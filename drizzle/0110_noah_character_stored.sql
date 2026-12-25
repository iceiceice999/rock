-- Noah: キャラクターを「しまう」「戻す」（R-noah-character-10）。足すだけ。しまった時刻の列（空 = しまっていない）。行は消さない。
ALTER TABLE noah_character_items ADD COLUMN stored_at INTEGER;
