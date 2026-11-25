
# Team 15 - Inventory Backend
FROM node:24-bookworm-slim

WORKDIR /app

# Install dependencies
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy application files
COPY . .

# Configure port
ENV PORT=4002
ENV NODE_ENV=development

EXPOSE 4002

# Start backend
CMD ["npm", "start"]
