package com.homebank.controller;

import com.homebank.dto.PretDTO;
import com.homebank.dto.EcheancierPretDTO;
import com.homebank.service.ServicePret;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/loans")
public class ControleurPret {

    private final ServicePret loanService;

    public ControleurPret(ServicePret loanService) {
        this.loanService = loanService;
    }

    @GetMapping
    public List<PretDTO> findAll() {
        return loanService.findAll();
    }

    /** Echeancier complet (tableau d'amortissement) pour le graphique et le tableau detaille. */
    @GetMapping("/{id}/schedule")
    public EcheancierPretDTO schedule(@PathVariable Long id) {
        return loanService.schedule(id);
    }

    @PostMapping
    public ResponseEntity<PretDTO> create(@RequestBody PretDTO payload) {
        return ResponseEntity.ok(loanService.create(payload));
    }

    @PutMapping("/{id}")
    public PretDTO update(@PathVariable Long id, @RequestBody PretDTO payload) {
        return loanService.update(id, payload);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        loanService.delete(id);
        return ResponseEntity.noContent().build();
    }
}
