export interface StageMasterResponse {
  id: string
  code: string
  name: string
  default_standard_days: number
  default_is_mandatory: boolean
  is_active?: boolean
  category: string | null
  description: string | null
}

export interface TemplateStageItemResponse {
  id: string
  stage_id: string
  stage_code: string
  stage_name: string
  sequence_order: number
  parallel_group: string | null
  standard_days: number
  is_mandatory: boolean
}

export interface SchemeTypeResponse {
  id: string
  code: string
  name: string
  description: string | null
  is_temporary_template: boolean
  is_active: boolean
  template_stages: TemplateStageItemResponse[]
}
