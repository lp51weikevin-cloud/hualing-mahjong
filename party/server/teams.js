'use strict';
const TEAMS = [
  ['燈籠隊', '#e0342b'], ['橘子隊', '#f08a1d'], ['元寶隊', '#cfa414'], ['年糕隊', '#5fae3a'], ['春聯隊', '#14997e'],
  ['湯圓隊', '#2fa7d8'], ['福袋隊', '#3a62d6'], ['舞獅隊', '#8a4bd0'], ['紅包隊', '#e0559b'], ['鞭炮隊', '#8b5a3a'],
].map(([name, color], i) => ({ i, name, color }));
const ANIMALS = ['cat', 'rabbit', 'bear', 'fox', 'sheep', 'panda', 'pig', 'penguin', 'elephant', 'frog'];
const BOT_NAMES = '小虎 阿福 豆豆 圓圓 小丸 阿寶 團子 麻糬 布丁 可樂 花生 芝麻 餅乾 奶茶 湯圓 米果 糖糖 泡芙 栗子 芋圓 波波 毛毛 球球 妞妞 皮皮 樂樂 旺旺 來福 多多 呆呆 果凍 紅豆 綠豆 地瓜 玉米 蘿蔔 丸子 肉鬆 鳳梨 芒果 荔枝 椰果 仙草 愛玉 粉圓 桂圓 蓮子 杏仁 核桃 腰果'.split(' ');
module.exports = { TEAMS, ANIMALS, BOT_NAMES };
