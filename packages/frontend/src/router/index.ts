import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import SharedDocumentView from '../views/SharedDocumentView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/share/:shareToken',
      name: 'shared-document',
      component: SharedDocumentView,
    },
    {
      path: '/:documentId?',
      name: 'document',
      component: HomeView,
    },
  ],
})

export default router
