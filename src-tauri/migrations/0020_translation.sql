-- 整句翻译的缓存：同一句、同一模型只请求一次
CREATE TABLE translation (
  sentence   TEXT NOT NULL,
  model      TEXT NOT NULL,
  zh         TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (sentence, model)
);
