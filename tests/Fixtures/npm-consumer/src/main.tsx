import './style.css';
import { createRoot } from 'react-dom/client';
import { DataTable, type DataTableResponse } from '@tooinfinity/inertia-datatables-react';

interface User {
  id: number;
  name: string;
}

const data: DataTableResponse<User> = {
  data: [],
  meta: {
    current_page: 1,
    per_page: 10,
    from: null,
    to: null,
    total: 0,
    last_page: 1,
  },
  query: {
    page: 1,
    per_page: 10,
    search: '',
    sort: [],
    searches: [],
    filters: [],
  },
  columns: [],
  config: {
    debounce: 300,
    per_page_options: [10, 25, 50],
  },
};

function App() {
  return <DataTable data={data} />;
}

createRoot(document.getElementById('root')!).render(<App />);
