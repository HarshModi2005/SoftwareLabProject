import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import './offline.js' // Added PWA offline capabilities
import App from './App.jsx'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
