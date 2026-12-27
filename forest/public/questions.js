/* 題庫。欄位：[國語, 台語漢字, 台羅, English, 說明, 禁用詞(國), 禁用詞(英)]；台語留空＝沿用國語字，請主持人用台語說。 */
const Q = (() => {
  const L = { kg: '幼稚園', e3: '小三', j1: '國一', nu: '營養系', md: '醫學系', el: '生活題' };
  const pics = [
    ['西瓜', '西瓜', 'si-kue', 'Watermelon', 'melon'], ['小狗', '狗仔', 'káu-á', 'Dog', 'dog'], ['雨傘', '雨傘', 'hōo-suànn', 'Umbrella', 'umbrella'],
    ['牙刷', '齒抿仔', 'khí-bín-á', 'Toothbrush', 'toothbrush'], ['公車', '公車', 'kong-tshia', 'Bus', 'bus'], ['月亮', '月娘', 'gue̍h-niû', 'Moon', 'moon'],
    ['大象', '象', 'tshiūnn', 'Elephant', 'elephant'], ['溜滑梯', '', '', 'Slide', 'slide'], ['冰淇淋', '', '', 'Ice cream', 'icecream'], ['消防員', '', '', 'Firefighter', 'fireman']
  ];
  const life = [
    ['茶壺', '茶鈷', 'tê-kóo', 'Teapot'], ['電視', '電視', 'tiān-sī', 'Television'], ['冰箱', '冰箱', 'ping-siunn', 'Fridge'], ['鋤頭', '鋤頭', 'tî-thâu', 'Hoe'],
    ['菜市場', '菜市仔', 'tshài-tshī-á', 'Market'], ['颱風', '風颱', 'hong-thai', 'Typhoon'], ['鳳梨', '王梨', 'ông-lâi', 'Pineapple'], ['芒果', '檨仔', 'suāinn-á', 'Mango'],
    ['玉米', '番麥', 'huan-be̍h', 'Corn'], ['剪刀', '鉸刀', 'ka-to', 'Scissors'], ['床', '眠床', 'bîn-tshn̂g', 'Bed'], ['眼鏡', '目鏡', 'ba̍k-kiànn', 'Glasses'],
    ['火車', '火車', 'hué-tshia', 'Train'], ['腳踏車', '跤踏車', 'kha-ta̍h-tshia', 'Bicycle'], ['蚊子', '蠓仔', 'báng-á', 'Mosquito'], ['電風扇', '電風', 'tiān-hong', 'Electric fan'],
    ['時鐘', '時鐘', 'sî-tsing', 'Clock'], ['紅包', '紅包', 'âng-pau', 'Red envelope'], ['月餅', '月餅', 'gue̍h-piánn', 'Mooncake'], ['粽子', '肉粽', 'bah-tsàng', 'Rice dumpling']
  ];
  const study = {
    e3: {
      國語: [['守株待兔', , , 'Waiting for luck', '比喻不努力，只想靠運氣得到成果。'], ['井底之蛙', , , 'Frog in a well', '比喻見識很少，以為世界就只有那麼大。'], ['日記', , , 'Diary', '把每天發生的事和心情寫下來。'], ['驚嘆號', , , 'Exclamation mark', '表示驚訝、高興等強烈語氣的標點符號。']],
      數學: [['毫米', , , 'Millimetre', '很小的長度單位，10 毫米等於 1 公分。'], ['分數', , , 'Fraction', '把一個東西平分後，表示其中幾份，例如四分之一。'], ['除法', , , 'Division', '把東西平均分，算出每份有多少，或可以分成幾份。'], ['圓的半徑', , , 'Radius', '從圓心到圓周的直線長度，是直徑的一半。']],
      自然: [['植物的根', , , 'Root', '抓住泥土，並吸收水分和養分。'], ['種子', , , 'Seed', '在適合的環境會發芽，長成新的植物。'], ['溶解', , , 'Dissolving', '像糖放進水裡，均勻散開後就看不見了。'], ['磁鐵', , , 'Magnet', '能吸住鐵；同極相斥，異極相吸。']],
      社會: [['家事', , , 'Housework', '掃地、洗碗等，全家人一起分擔的工作。'], ['儲蓄', , , 'Saving money', '把暫時不用的錢存起來，留到需要時使用。'], ['班長', , , 'Class leader', '幫忙老師和同學，替全班服務的人。'], ['里長', , , 'Village chief', '由里民選出來，為里內居民服務的人。']],
      英文: [['蘋果', , , 'Apple', 'apple：蘋果。An apple a day.'], ['狗', , , 'Dog', 'dog：狗。I have a dog.'], ['老師', , , 'Teacher', 'teacher：老師。She is a teacher.'], ['雨傘', , , 'Umbrella', 'umbrella：雨傘，前面用 an。']]
    },
    j1: {
      國文: [['絕句', , , 'Chinese quatrain', '近體詩的一種，全首四句，每句五個字或七個字。', '詩、四句', 'poem, four'], ['論語', , , 'The Analects', '記錄孔子和弟子言行的書，由弟子和再傳弟子編成。', '孔子、學生', 'Confucius, book'], ['擬人', , , 'Personification', '把動物或東西當成人來寫，例如「風在唱歌」。', '人、比喻', 'person, human'], ['寓言', , , 'Fable', '用簡短的故事說明道理，例如龜兔賽跑。', '故事、道理', 'story, lesson']],
      數學: [['負數', , , 'Negative number', '比 0 小的數，例如零下 5 度可以寫成 −5。', '零、減', 'zero, minus'], ['絕對值', , , 'Absolute value', '一個數在數線上到 0 的距離，所以不會是負的。', '距離、數線', 'distance, line'], ['質數', , , 'Prime number', '大於 1，而且只有 1 和自己這兩個正因數，例如 7。', '因數、整除', 'factor, divide'], ['方程式', , , 'Equation', '含有未知數的等式，例如 x + 3 = 8。', '未知數、等於', 'unknown, equal']],
      自然: [['細胞', , , 'Cell', '生物體構造和功能的基本單位。', '顯微鏡、最小', 'microscope, small'], ['光合作用', , , 'Photosynthesis', '植物利用光能，把二氧化碳和水變成養分，並放出氧氣。', '陽光、葉子', 'sun, leaf'], ['酵素', , , 'Enzyme', '讓生物體內化學反應變快的物質，大多是蛋白質。', '消化、加快', 'digest, fast'], ['血糖', , , 'Blood sugar', '血液中的葡萄糖，能供應細胞能量，身體會讓它保持穩定。', '糖、胰島素', 'sugar, insulin']],
      社會: [['經緯度', , , 'Latitude and longitude', '用經線和緯線的度數，標出地球上的位置。', '地圖、線', 'map, line'], ['季風', , , 'Monsoon', '隨季節改變方向的風。臺灣冬天多吹東北季風，夏天多吹西南季風。', '風、季節', 'wind, season'], ['人權', , , 'Human rights', '每個人生來就應該享有的權利。', '權利、平等', 'right, equal'], ['鄭成功', , , 'Koxinga', '率軍來臺，1662 年荷蘭人投降，結束在臺灣的統治。', '荷蘭、臺南', 'Dutch, Tainan']],
      英文: [['圖書館', , , 'Library', 'library：圖書館。Let’s study in the library.', '書、借', 'book, read'], ['天氣', , , 'Weather', 'weather：天氣。How’s the weather today?', '下雨、晴天', 'rain, sunny'], ['生日', , , 'Birthday', 'birthday：生日。When is your birthday?', '蛋糕、派對', 'cake, party'], ['醫院', , , 'Hospital', 'hospital：醫院。He works in a hospital.', '醫生、生病', 'doctor, sick']]
    },
    nu: { 專業: [['膳食纖維', , , 'Dietary fibre', '人體的消化酵素無法分解的植物成分，蔬果和全穀裡很多。'], ['蛋白質', , , 'Protein', '由胺基酸組成，是建造和修補身體的重要材料。'], ['飽和脂肪', , , 'Saturated fat', '在室溫下大多是固體，例如豬油和奶油含量較高。'], ['升糖指數', , , 'Glycaemic index', '比較食物吃下後，讓血糖上升快慢的指標。'], ['基礎代謝', , , 'Basal metabolism', '身體完全休息時，維持呼吸、心跳等所需要的能量。'], ['電解質', , , 'Electrolytes', '溶在體液中帶電的礦物質，例如鈉和鉀。'], ['酸鹼值', , , 'pH value', '表示酸鹼程度的數值；室溫下 7 是中性，越小越酸。'], ['必需胺基酸', , , 'Essential amino acids', '身體無法自己做出足夠的量，必須從食物取得的胺基酸。'], ['營養標示', , , 'Nutrition label', '食品包裝上，寫著熱量和各種營養素含量的表格。'], ['梅納反應', , , 'Maillard reaction', '胺基酸和糖受熱後，產生褐色和香味，例如烤麵包。']] },
    md: { 專業: [['抗體', , , 'Antibody', '免疫系統製造的蛋白質，能認出並黏住特定的病菌。'], ['疫苗', , , 'Vaccine', '讓身體先認識病菌的特徵，下次遇到就能更快反應。'], ['發炎', , , 'Inflammation', '身體對受傷或感染的反應，常見紅、腫、熱、痛。'], ['抗藥性', , , 'Drug resistance', '微生物改變後，原本有效的藥變得效果差或無效。'], ['粒線體', , , 'Mitochondrion', '細胞裡產生大部分能量的構造，常被比喻成發電廠。'], ['ATP', , , 'ATP', '細胞直接使用的能量分子，像隨時可花的零錢。'], ['DNA 複製', , , 'DNA replication', '細胞分裂前，把遺傳資料照樣抄一份。'], ['酵素', , , 'Enzyme', '讓身體裡的化學反應變快，本身不會被用掉的物質。'], ['寄生蟲', , , 'Parasite', '住在其他生物身上或體內，靠牠取得養分的生物。'], ['自體免疫', , , 'Autoimmunity', '免疫系統認錯對象，攻擊自己身體的組織。']] }
  };
  const all = [];
  const add = (lv, s, a, o) => all.push({ id: all.length, lv, s, z: a[0], t: a[1] || '', r: a[2] || '', e: a[3], x: a[4] || '', n: a[5] || '', ne: a[6] || '', ...o });
  pics.forEach((a) => add('kg', '看圖', a.slice(0, 4), { p: a[4] }));
  life.forEach((a) => add('life', '生活', a, {}));
  for (const lv in study) for (const s in study[lv]) study[lv][s].forEach((a) => add(lv, s, a, { idea: !/英文/.test(s) && !/^(班長|里長|鄭成功|磁鐵|種子|植物的根|日記)$/.test(a[0]), en: s === '英文' }));
  return { levels: L, all, pics: all.filter((q) => q.p) };
})();
if (typeof module !== 'undefined') module.exports = Q;
