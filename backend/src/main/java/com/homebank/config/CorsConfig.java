package com.homebank.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class CorsConfig {

    @Bean
    public WebMvcConfigurer corsConfigurer() {
        return new WebMvcConfigurer() {
            @Override
            public void addCorsMappings(CorsRegistry registry) {
                // Serveur de dev Vite (IntelliJ « Front »), sous ses deux noms :
                // il n'ecoute que sur 127.0.0.1 (voir vite.config.mjs), et
                // "localhost" reste l'adresse tapee a la main. Toute autre
                // origine recoit un 403 ("Invalid CORS request"). L'application
                // de bureau relaie ses appels sans en-tete Origin (voir
                // desktop/src/protocole.js).
                registry.addMapping("/api/**")
                        .allowedOrigins("http://localhost:5173", "http://127.0.0.1:5173")
                        .allowedMethods("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS")
                        .allowedHeaders("*");
            }
        };
    }
}
