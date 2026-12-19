FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build

# Set after the build, which needs the development tools.
ENV NODE_ENV=production

RUN mkdir -p uploads

EXPOSE 3000

CMD ["sh", "-c", "npm run migrate:prod && npm start"]
