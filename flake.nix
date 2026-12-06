{
  description = "vacuous";

  inputs.nixpkgs.url = "https://channels.nixos.org/nixos-unstable/nixexprs.tar.zst";

  outputs =
    { self, nixpkgs }:
    let
      forAll =
        f:
        nixpkgs.lib.genAttrs [
          "x86_64-linux"
          "aarch64-linux"
        ] (system: f nixpkgs.legacyPackages.${system});

      # the formatters treefmt.toml calls
      treefmt =
        pkgs:
        pkgs.treefmt.withConfig {
          configFile = ./treefmt.toml;
          runtimeInputs = [ pkgs.nixfmt ];
        };
    in
    {
      formatter = forAll treefmt;

      checks = forAll (pkgs: {
        formatting = (treefmt pkgs).check self;
      });

      devShells = forAll (pkgs: {
        default = pkgs.mkShell {
          packages = with pkgs; [
            deno
            prettier
            (treefmt pkgs)
          ];
        };
      });
    };
}
