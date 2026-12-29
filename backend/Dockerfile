FROM node:22-alpine
WORKDIR /app
COPY backend/package*.json ./backend/
RUN npm --prefix backend install --omit=dev
COPY backend ./backend
RUN npm --prefix backend run build
EXPOSE 4000
CMD ["node", "backend/dist/index.js"]
