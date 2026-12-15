// Shared by the test server and the tests
export const APP_PORT = 3100
export const SERVICES_PORT = 3101 // photo store and captured emails
export const DB_PROXY_PORT = 3102
export const DB_PORT = 3103
export const SMTP_PORT = 3104

export const APP_URL = `http://localhost:${APP_PORT}`
export const SERVICES_URL = `http://localhost:${SERVICES_PORT}`
export const PASSPHRASE = "e2e family passphrase"
