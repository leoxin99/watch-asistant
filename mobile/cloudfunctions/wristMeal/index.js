'use strict'
const cloud = require('wx-server-sdk')
const { makeHandler } = require('./gateway')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV, throwOnNotFound: false })
exports.main = makeHandler({
  context: () => cloud.getWXContext(),
  database: () => cloud.database(),
  env: process.env,
})
