# State stays on this machine. It contains the generated password and is not committed.

provider "kubernetes" {
  config_path    = pathexpand("~/.kube/config")
  config_context = "k3d-obdeck"
}

provider "helm" {
  kubernetes = {
    config_path    = pathexpand("~/.kube/config")
    config_context = "k3d-obdeck"
  }
}

module "platform" {
  source = "../modules/platform"
}
