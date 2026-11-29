# ベースイメージ
FROM node:22-alpine

# 作業ディレクトリ作成
WORKDIR /usr/src/api

# 依存関係ファイルをコピーしてnpm install
COPY package*.json ./
RUN npm install

# アプリコードをコピー（後でdocker-composeで上書きされる）
COPY . .

EXPOSE 9229

# コンテナ起動時のコマンド
CMD ["npm", "run", "dev"]