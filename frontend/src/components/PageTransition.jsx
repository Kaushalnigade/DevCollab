import { motion, useReducedMotion } from "motion/react";

function PageTransition({ children }) {
    const shouldReduceMotion = useReducedMotion();

    return (
        <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
                shouldReduceMotion
                    ? { duration: 0 }
                    : {
                          duration: 0.24,
                          ease: [0.22, 1, 0.36, 1],
                      }
            }
        >
            {children}
        </motion.div>
    );
}

export default PageTransition;
