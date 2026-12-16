// Public labels and policy links only. Credentials never belong in this package.
const vendors = {
  boohee: [
    '薄荷科学 AI',
    'https://api.boohee.com/open-interface/v1/string/market_page?title=boohee_ai_privacy',
  ],
  qwen: ['阿里云千问', 'https://help.aliyun.com/zh/model-studio/privacy-notice'],
  deepseek: ['DeepSeek Flash', 'https://cdn.deepseek.com/policies/zh-CN/deepseek-privacy-policy.html'],
  glm: ['智谱 GLM', 'https://docs.bigmodel.cn/cn/terms/privacy-policy'],
}
const registered = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(vendors, id)
function vendor(id) {
  return registered(id) ? { id, label: vendors[id][0], policy: vendors[id][1] } : null
}
function status(data, cloud = false) {
  const id = !cloud && data.photo_provider === undefined ? 'boohee' : data.photo_provider
  const allowed = registered(id) && (!cloud || id !== 'boohee')
  return {
    photos: data.photos === true && allowed,
    provider: allowed ? id : '',
    day_left: data.day_left,
    month_left: data.month_left,
  }
}
module.exports = { vendor, status }
