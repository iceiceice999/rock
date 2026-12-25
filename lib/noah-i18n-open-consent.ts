/**
 * 「みんなの表」への同意と取り消しの文（W-noah-data-commons-2）。順は en・zh-CN・ko・es・ar。
 * 使う所: components/noah-pain-entrance.tsx（同意の印）と components/noah-open-consent-withdraw.tsx（取り消し）。
 * 文の「3 人」は lib/noah-open-data.ts の minPeople と同じ数（tests/noah-open-consent-ui.test.mjs で確かめる）。
 */
export const NOAH_OPEN_CONSENT_MESSAGES: Record<string, readonly [string, string, string, string, string]> = {
  '名前と文は出さずに、みんなの表に足す': ['Add to the public table, without my name or words', '加入公开表格（不显示姓名和文字）', '이름과 글은 빼고 모두의 표에 추가', 'Añadir a la tabla pública, sin mi nombre ni mis palabras', 'الإضافة إلى الجدول العام دون اسمي أو كلماتي'],
  '印は付けなくても記録できます。足す時は、次の文を読み、印を付けてから、上の「消えた」か「消えなかった」を押してください。': [
    'You can record without ticking this. To add it, read the text below, tick the box, then press one of the two answers above.',
    '不勾选也可以记录。如要加入，请先阅读以下说明并勾选，再点击上方两个答案之一。',
    '선택하지 않아도 기록할 수 있습니다. 추가하려면 아래 글을 읽고 선택한 뒤, 위의 두 답 중 하나를 누르세요.',
    'Puedes registrar sin marcar la casilla. Para añadirlo, lee el texto siguiente, marca la casilla y pulsa una de las dos respuestas de arriba.',
    'يمكنك التسجيل دون تحديد المربع. للإضافة، اقرأ النص التالي وحدد المربع ثم اضغط إحدى الإجابتين أعلاه.',
  ],
  '表に出るのは、困りごとの型・使った道・「消えた」と「消えなかった」の数だけです。同じ型と道に 3 人以上がそろった行だけを、だれでも見られる表に出します。': [
    'The table shows only the type of problem, the route used, and how many times it was solved or not solved. Anyone can see the table, and a row appears only when at least 3 people share the same type and route.',
    '表格只显示困扰类型、所用方法，以及已解决和未解决的数量。任何人都能查看表格，但只有同一类型和方法达到 3 人以上时才会显示该行。',
    '표에는 고민의 유형, 사용한 방법, 해결됨과 해결되지 않음의 수만 나옵니다. 누구나 볼 수 있는 표이며, 같은 유형과 방법에 3명 이상이 모인 행만 나옵니다.',
    'La tabla solo muestra el tipo de problema, la vía usada y cuántas veces se resolvió o no. Cualquiera puede verla, y una fila aparece solo cuando al menos 3 personas comparten el mismo tipo y vía.',
    'لا يعرض الجدول إلا نوع المشكلة والطريقة المستخدمة وعدد مرات الحل وعدمه. يمكن للجميع رؤيته، ولا يظهر الصف إلا إذا اشترك 3 أشخاص على الأقل في النوع والطريقة نفسيهما.',
  ],
  'いつでも、「成果データ」の画面から外せます。ただし、すでに人が写した表からは消せません。': [
    'You can remove your records at any time from the results data screen. However, they cannot be erased from copies of the table that people have already made.',
    '您可以随时在成果数据页面中移除。但是，无法从他人已经复制的表格中删除。',
    '언제든지 성과 데이터 화면에서 뺄 수 있습니다. 다만 다른 사람이 이미 복사한 표에서는 지울 수 없습니다.',
    'Puedes retirar tus registros en cualquier momento desde la pantalla de datos de resultados. Sin embargo, no se pueden borrar de las copias de la tabla que otras personas ya hayan hecho.',
    'يمكنك إزالة سجلاتك في أي وقت من شاشة بيانات النتائج. لكن لا يمكن حذفها من نسخ الجدول التي أخذها الآخرون بالفعل.',
  ],
  '「成果データ」の画面を開く': ['Open the results data screen', '打开成果数据页面', '성과 데이터 화면 열기', 'Abrir la pantalla de datos de resultados', 'فتح شاشة بيانات النتائج'],
  'みんなの表': ['Public table', '公开表格', '모두의 표', 'Tabla pública', 'الجدول العام'],
  '「困りごとから選ぶ」で、みんなの表に足した記録を、全部まとめて外します。あなたの記録そのものは残ります。すでに人が写した表からは消せません。': [
    'This removes all the records you added to the public table from “Start from a problem”. Your records themselves are kept. They cannot be erased from copies of the table that people have already made.',
    '将您在“从困扰开始选”中加入公开表格的所有记录一并移除。您的记录本身会保留。无法从他人已经复制的表格中删除。',
    '‘고민에서 고르기’에서 모두의 표에 추가한 기록을 한꺼번에 뺍니다. 기록 자체는 남습니다. 다른 사람이 이미 복사한 표에서는 지울 수 없습니다.',
    'Esto retira todos los registros que añadiste a la tabla pública desde «Empezar por un problema». Tus registros se conservan. No se pueden borrar de las copias de la tabla que otras personas ya hayan hecho.',
    'يزيل هذا كل السجلات التي أضفتها إلى الجدول العام من «ابدأ من مشكلة». تبقى سجلاتك نفسها محفوظة. لا يمكن حذفها من نسخ الجدول التي أخذها الآخرون بالفعل.',
  ],
  'みんなの表から外す': ['Remove from the public table', '从公开表格中移除', '모두의 표에서 빼기', 'Retirar de la tabla pública', 'الإزالة من الجدول العام'],
  '外しています…': ['Removing…', '正在移除…', '빼는 중…', 'Retirando…', 'جارٍ الإزالة…'],
  'みんなの表から外しました。次の集計から消えます（ふつう 10 分以内）。すでに人が写した表からは消せません。': [
    'Removed from the public table. Your records will be gone from the next update (usually within 10 minutes). They cannot be erased from copies that people have already made.',
    '已从公开表格中移除。下次汇总时将不再包含（通常在 10 分钟内）。无法从他人已经复制的表格中删除。',
    '모두의 표에서 뺐습니다. 다음 집계부터 사라집니다(보통 10분 이내). 다른 사람이 이미 복사한 표에서는 지울 수 없습니다.',
    'Retirado de la tabla pública. Tus registros desaparecerán en la próxima actualización (normalmente en 10 minutos). No se pueden borrar de las copias que otras personas ya hayan hecho.',
    'تمت الإزالة من الجدول العام. ستختفي سجلاتك من التحديث التالي (عادةً خلال 10 دقائق). لا يمكن حذفها من النسخ التي أخذها الآخرون بالفعل.',
  ],
  '外すには、Noah を開き直してから、もう一度押してください。': ['To remove your records, reopen Noah and press again.', '如要移除，请重新打开 Noah 后再点击。', '빼려면 Noah를 다시 연 뒤 한 번 더 누르세요.', 'Para retirarlos, vuelve a abrir Noah y pulsa otra vez.', 'للإزالة، أعد فتح Noah ثم اضغط مرة أخرى.'],
  '外せませんでした。少し待ってから、もう一度押してください。': ['Could not remove them. Wait a moment and press again.', '未能移除。请稍候再点击。', '빼지 못했습니다. 잠시 후 다시 누르세요.', 'No se pudieron retirar. Espera un momento y pulsa otra vez.', 'تعذرت الإزالة. انتظر قليلًا ثم اضغط مرة أخرى.'],
  '外せませんでした。通信を確かめてから、もう一度押してください。': ['Could not remove them. Check your connection and press again.', '未能移除。请检查网络后再点击。', '빼지 못했습니다. 통신을 확인한 뒤 다시 누르세요.', 'No se pudieron retirar. Comprueba la conexión y pulsa otra vez.', 'تعذرت الإزالة. تحقق من الاتصال ثم اضغط مرة أخرى.'],
};
