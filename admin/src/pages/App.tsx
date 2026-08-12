import { Page } from '@strapi/strapi/admin';
import { Routes, Route } from 'react-router-dom';

import { HomePage } from './HomePage';
import Uploader from './Uploader';

const App = () => {
  return (
    <Routes>
      <Route index element={<HomePage />} />
      <Route path="upload/:documentId" element={<Uploader />} />
      <Route path="*" element={<Page.Error />} />
    </Routes>
  );
};

export default App;
