import { useEffect } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { Toaster } from "./components/ui/sonner";
import { AuthProvider } from "./context/AuthContext";
import { CartProvider } from "./context/CartContext";
import { Header } from "./components/shop/Header";
import { Footer } from "./components/shop/Footer";
import { CookieBanner } from "./components/shop/CookieBanner";
import Home from "./pages/Home";
import Catalog from "./pages/Catalog";
import Product from "./pages/Product";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import Account from "./pages/Account";
import OrderDetail from "./pages/OrderDetail";
import Admin from "./pages/Admin";
import { PaymentSuccess, PaymentCancel } from "./pages/PaymentResult";
import { Login, Register, Forgot, Reset } from "./pages/Auth";
import { LegalPage, FaqPage, ContactPage, ProLanding } from "./pages/Legal";
import { useSeo } from "./lib/seo";
import { CATEGORIES } from "./lib/api";

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function NotFound() {
  useSeo({ title: "Page introuvable", noindex: true });
  return <div className="py-32 text-center font-display text-5xl">Page introuvable</div>;
}

function AppRouter() {
  return (
    <>
      <ScrollTop />
      <Header />
      <main className="min-h-[60vh]">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/catalogue" element={<Catalog />} />
          {CATEGORIES.map((c) => <Route key={c.slug} path={`/${c.slug}`} element={<Catalog key={c.slug} category={c.slug} />} />)}
          <Route path="/produit/:slug" element={<Product />} />
          <Route path="/panier" element={<Cart />} />
          <Route path="/commande" element={<Checkout />} />
          <Route path="/payment/success" element={<PaymentSuccess />} />
          <Route path="/payment/cancel" element={<PaymentCancel />} />
          <Route path="/connexion" element={<Login />} />
          <Route path="/inscription" element={<Register />} />
          <Route path="/mot-de-passe-oublie" element={<Forgot />} />
          <Route path="/reinitialiser" element={<Reset />} />
          <Route path="/compte" element={<Account />} />
          <Route path="/compte/commandes/:id" element={<OrderDetail />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/espace-pro" element={<ProLanding />} />
          <Route path="/pages/:slug" element={<LegalPage />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
      <CookieBanner />
    </>
  );
}

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <AuthProvider>
          <CartProvider>
            <AppRouter />
            <Toaster position="top-center" richColors />
          </CartProvider>
        </AuthProvider>
      </BrowserRouter>
    </div>
  );
}

export default App;
