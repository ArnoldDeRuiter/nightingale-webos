# Build from the root of the repository: docker build -f phone-mic/Dockerfile .
FROM node:24-alpine
RUN apk add --no-cache openssl && mkdir /data && chown node /data
WORKDIR /app
COPY phone-mic/package.json phone-mic/package-lock.json ./
RUN npm ci --omit=dev
COPY phone-mic/server.js phone-mic/start.sh phone-mic/index.html phone-mic/songs.html js/pitch.js ./
USER node
VOLUME /data
EXPOSE 8443
CMD ["sh", "start.sh"]
