function PageTransition({ children }) {
    return (
        <div className="motion-safe:animate-[page-enter_240ms_cubic-bezier(0.22,1,0.36,1)]">
            {children}
        </div>
    );
}

export default PageTransition;
