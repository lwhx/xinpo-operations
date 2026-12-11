import { newPublications, type Draft, type Phone, type Series } from "./workspace"

export const initialPhones: Phone[] = [
  ["01", "Ethan", "网红时尚A+B+C", "19007579882"],
  ["02", "Luna", "艺术时尚A+B+C", "19007578805"],
  ["03", "Owen", "艺术极简A", "18024133389"],
  ["04", "Iris", "时尚轻奢", "18024133326"],
  ["05", "Hugo", "时尚奶油", ""],
  ["06", "Mia", "时尚中古", "18024133393"],
  ["07", "Clark", "简约时尚", "18942438881"],
  ["08", "Stella", "极简床", "18022796298"],
  ["09", "Felix", "中古风床", ""],
  ["10", "Zoe", "休闲椅", ""],
  ["11", "Arthur", "奢石餐桌", "18024133316"],
  ["12", "Vera", "洞石餐桌", "18145776668"],
  ["13", "Reed", "全屋配套", "18042818889"],
].map(([id, account, positioning, phoneNumber]) => ({ id, account, positioning, phoneNumber, intervalDays: null }))

export const initialSeries: Series[] = [
  ["01", "01", "01.网红时尚A系列"],
  ["02", "01", "02.网红时尚B系列"],
  ["03", "01", "03.网红时尚C系列"],
  ["04", "02", "04.艺术时尚A系列"],
  ["05", "02", "05.艺术时尚B系列"],
  ["06", "02", "06.艺术时尚C系列"],
  ["07", "03", "07.艺术极简A系列"],
  ["08", "04", "08.时尚轻奢A系列"],
  ["09", "05", "09.时尚奶油A系列"],
  ["10", "06", "10.时尚中古A系列"],
  ["11", "07", "11.简约时尚A系列"],
].map(([id, phoneId, name]) => ({
  id, phoneId, name, path: "Z:\\整案家具智能交付\\" + name,
}))

// The original folder spelling and punctuation are preserved from the supplied screenshot.
export const initialNotes: (Draft & { id: string })[] = [
  ["screenshot-1208-geladuo", "10", "12-08格拉朵沙发", "格拉朵沙发", "2026-12-08"],
  ["screenshot-1205-haiyan", "01", "12-05海盐沙发", "海盐沙发", "2026-12-05"],
  ["screenshot-1209-gelande", "02", "12-09-格兰德沙发", "格兰德沙发", "2026-12-09"],
  ["screenshot-1209-qundao", "05", "12-09群岛沙发", "群岛沙发", "2026-12-09"],
].map(([id, seriesId, folderName, product, generatedDate]) => {
  const series = initialSeries.find(item => item.id === seriesId)!
  return {
    id, phoneId: series.phoneId, seriesId, folderName, product, generatedDate,
    model: "", folderPath: series.path + "\\" + folderName,
    materialStage: "ready", remarks: "", publications: newPublications("unknown"),
  }
})
