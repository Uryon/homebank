import axios from 'axios'

const api = axios.create({
    baseURL: '/api'
})

// Démo web (npm run build:demo-web) : réponses enregistrées, sans serveur
// (voir demo/fauxServeur.js) ; module absent des autres builds.
if (import.meta.env.MODE === 'demo-web') {
    api.defaults.adapter = config => import('../demo/fauxServeur.js').then(m => m.demoAdapter(config))
}

export const AccountsAPI = {
    list: () => api.get('/accounts').then(r => r.data),
    balances: () => api.get('/accounts/balances').then(r => r.data),
    create: (payload) => api.post('/accounts', payload).then(r => r.data),
    update: (id, payload) => api.put(`/accounts/${id}`, payload).then(r => r.data),
    remove: (id) => api.delete(`/accounts/${id}`),
    reconciliation: (id, date, statementBalance) =>
        api.get(`/accounts/${id}/reconciliation`, { params: { date, statementBalance } }).then(r => r.data),
    adjustBalance: (id, date, actualBalance) =>
        api.post(`/accounts/${id}/balance-adjustment`, null, { params: { date, actualBalance } }).then(r => r.data),
    validateReconciled: (id, date) =>
        api.post(`/accounts/${id}/reconciliation/validate`, null, { params: { date } }).then(r => r.data)
}

export const CategoriesAPI = {
    list: () => api.get('/categories').then(r => r.data),
    create: (payload) => api.post('/categories', payload).then(r => r.data),
    update: (id, payload) => api.put(`/categories/${id}`, payload).then(r => r.data),
    remove: (id) => api.delete(`/categories/${id}`),
    merge: (sourceIds, targetId) => api.post('/categories/merge', { sourceIds, targetId }).then(r => r.data),
    toggleHidden: (id) => api.post(`/categories/${id}/toggle-hidden`).then(r => r.data),
    toggleAnnualized: (id) => api.post(`/categories/${id}/toggle-annualized`).then(r => r.data)
}

export const TransactionsAPI = {
    list: (params) => api.get('/transactions', { params }).then(r => r.data),
    create: (payload) => api.post('/transactions', payload).then(r => r.data),
    update: (id, payload) => api.put(`/transactions/${id}`, payload).then(r => r.data),
    remove: (id) => api.delete(`/transactions/${id}`),
    removeBulk: (ids) => api.delete('/transactions/bulk', { data: ids }).then(r => r.data),
    // accountId absent : toutes les transactions en attente, tous comptes confondus.
    removePending: (accountId) => api.delete('/transactions/pending', { params: { accountId } }).then(r => r.data),
    split: (id, payload) => api.post(`/transactions/${id}/split`, payload).then(r => r.data),
    undoSplit: (id, payload) => api.post(`/transactions/${id}/undo-split`, payload).then(r => r.data),
    validateAll: (accountId) => api.post('/transactions/validate-all', null, { params: { accountId } }).then(r => r.data),
    toggleValidated: (id) => api.post(`/transactions/${id}/toggle-validated`).then(r => r.data),
    togglePeriodicExpense: (id) => api.post(`/transactions/${id}/toggle-periodic-expense`).then(r => r.data),
    toggleExceptional: (id) => api.post(`/transactions/${id}/toggle-exceptional`).then(r => r.data),
    bulkUpdate: (payload) => api.put('/transactions/bulk', payload).then(r => r.data),
    periodicSuggestions: () => api.get('/transactions/periodic-suggestions').then(r => r.data),
    ignorePeriodicSuggestion: (ids) => api.post('/transactions/ignore-periodic-suggestion', ids).then(r => r.data),
    unignorePeriodicSuggestion: (ids) => api.post('/transactions/unignore-periodic-suggestion', ids).then(r => r.data),
    duplicates: () => api.get('/transactions/duplicates').then(r => r.data),
    duplicateCount: () => api.get('/transactions/duplicates/count').then(r => r.data),
    // Annule une création ou un import : la ligne du relevé reste importable.
    undoCreation: (ids) => api.post('/transactions/undo-creation', ids).then(r => r.data),
    // Annule une suppression, à partir des transactions telles qu'elles étaient.
    restore: (snapshots) => api.post('/transactions/restore', snapshots).then(r => r.data),
    markNotDuplicate: (ids) => api.post('/transactions/mark-not-duplicate', ids).then(r => r.data),
    unmarkNotDuplicate: (ids) => api.post('/transactions/unmark-not-duplicate', ids).then(r => r.data),
    transfer: (payload) => api.post('/transactions/transfer', payload).then(r => r.data)
}

export const ReportsAPI = {
    expensesByCategory: (params) => api.get('/reports/expenses-by-category', { params }).then(r => r.data),
    monthlyCategoryAnalysis: (params) => api.get('/reports/monthly-category-analysis', { params }).then(r => r.data),
    monthlySavings: (params) => api.get('/reports/monthly-savings', { params }).then(r => r.data),
    balanceForecast: (params) => api.get('/reports/balance-forecast', { params }).then(r => r.data),
    periodicExpenses: () => api.get('/reports/periodic-expenses').then(r => r.data),
    cellTransactions: (params) => api.get('/reports/cell-transactions', { params }).then(r => r.data)
}

export const PayeesAPI = {
    list: () => api.get('/payees').then(r => r.data),
    create: (payload) => api.post('/payees', payload).then(r => r.data),
    /**
     * Recréation par une annulation (suppression, fusion) : un homonyme y est
     * permis, contrairement à une création depuis la page Tiers (voir
     * ServiceTiers#create).
     */
    restore: (payload) => api.post('/payees', payload, { params: { restauration: true } }).then(r => r.data),
    update: (id, payload) => api.put(`/payees/${id}`, payload).then(r => r.data),
    remove: (id) => api.delete(`/payees/${id}`),
    merge: (sourceIds, targetId, pattern) => api.post('/payees/merge', { sourceIds, targetId, pattern }).then(r => r.data),
    autoCategorize: () => api.post('/payees/auto-categorize').then(r => r.data),
    previewCleanup: () => api.get('/payees/computed-label-cleanup').then(r => r.data),
    cleanup: (payeeIds) => api.post('/payees/computed-label-cleanup', payeeIds).then(r => r.data),
    undoCleanup: (cleanedPayees) => api.post('/payees/computed-label-cleanup/undo', cleanedPayees)
}

export const LoansAPI = {
    list: () => api.get('/loans').then(r => r.data),
    schedule: (id) => api.get(`/loans/${id}/schedule`).then(r => r.data),
    create: (payload) => api.post('/loans', payload).then(r => r.data),
    update: (id, payload) => api.put(`/loans/${id}`, payload).then(r => r.data),
    remove: (id) => api.delete(`/loans/${id}`)
}

export const ImportAPI = {
    last: () => api.get('/import/last').then(r => r.data),
    csv: (file, accountId) => {
        const form = new FormData()
        form.append('file', file)
        form.append('accountId', accountId)
        return api.post('/import/csv', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data)
    },
    qif: (file, accountId) => {
        const form = new FormData()
        form.append('file', file)
        form.append('accountId', accountId)
        return api.post('/import/qif', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data)
    }
}

/** Sauvegarde complète des données et restauration (voir ServiceSauvegarde côté backend). */
export const BackupAPI = {
    /** Fichier JSON brut (Blob), tel que le serveur l'a produit. */
    download: () => api.get('/sauvegarde', { responseType: 'blob' }).then(r => r.data),
    info: () => api.get('/sauvegarde/info').then(r => r.data),
    restore: (file) => {
        const form = new FormData()
        form.append('file', file)
        return api.post('/sauvegarde/restauration', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data)
    },
    undoRestore: (fichier) => api.post('/sauvegarde/restauration/annulation', { fichier }).then(r => r.data)
}

export default api
